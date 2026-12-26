# pothos-prisma-generator

[![](https://img.shields.io/npm/l/pothos-prisma-generator)](https://www.npmjs.com/package/pothos-prisma-generator)
[![](https://img.shields.io/npm/v/pothos-prisma-generator)](https://www.npmjs.com/package/pothos-prisma-generator)
[![](https://img.shields.io/npm/dw/pothos-prisma-generator)](https://www.npmjs.com/package/pothos-prisma-generator)
[![](https://deepwiki.com/badge.svg)](https://deepwiki.com/node-libraries/pothos-prisma-generator)

Automatic generation of GraphQL schema from a **Prisma ORM 8** contract (`@prisma/orm-postgres`) for [Pothos GraphQL](https://pothos-graphql.dev/) (`@pothos/plugin-prisma-next`).

![](https://raw.githubusercontent.com/node-libraries/pothos-prisma-generator/master/documents/screenshot01.png)

## Overview

`pothos-prisma-generator` v2 automatically generates full-featured GraphQL queries, mutations, relation fields, relation counts, and filters directly from your Prisma ORM 8 `contract.json`—with zero extra codegen steps.

Configuration uses a layered, type-safe TypeScript API (`use`, `all`, `models`) inspired by [`pothos-drizzle-generator`](https://github.com/node-libraries/pothos-drizzle-generator).

### Supported Operations & Features

- **Queries**: `findMany<Model>`, `findFirst<Model>`, `findUnique<Model>`, `count<Model>`, `aggregate<Model>`
- **Mutations**: `createOne<Model>`, `createMany<Model>`, `upsertOne<Model>`, `update<Model>`, `updateOne<Model>`, `delete<Model>`, `deleteOne<Model>`
- **Relations**: Automatic 1-to-1 / N-to-1 / 1-to-many relation fields with nested filtering, sorting, pagination, `<relation>Count` fields, and nested `create` / `connect` / `disconnect` / `set` / `delete` mutations
- **Advanced Filtering**: `AND`, `OR`, `NOT`, `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `like`, `notLike`, `ilike`, `notIlike`, `contains`, `notContains`, `startsWith`, `endsWith`, `icontains`, `notIcontains`, `istartsWith`, `iendsWith`, `isNull`, `isNotNull`, and relation filters (`some`, `every`, `none`)
- **Security & Authorization**: `executable`, `where`, `inputData`, `fieldReadable` (dynamic field masking), `depthLimit`, `limit`, and unfiltered `update`/`delete` protection (`allowUnfilteredMutation`)
- **Layered Type-Safe Configuration**: `use` (model selection), `all` (global defaults), `models` (per-model overrides)
- **Custom Fields**: Add computed or custom fields directly via `customFields`
- **Async Callbacks**: `executable`, `where`, `limit`, `depthLimit`, `orderBy`, and `inputData` all support `Promise` return values
- **Built-in Scalars**: Lazily auto-registers only the GraphQL scalars actually used by your models (`BigInt`, `Date`, `DateTime`, `Bytes`, `Json`, `Decimal`)

---

## Requirements

- **Node.js**: `22.20+` or `24.11+`
- **TypeScript**: `>=5.9`
- **Prisma ORM 8**: `@prisma/orm-postgres` `^8.0.1` (with matching `@prisma/orm-*` peer dependencies)
- **Pothos**: `@pothos/core` `^4.18.2`, `@pothos/plugin-prisma-next` `^0.2.0`

> **Note on `graphql` versions**: If you combine `graphql@17` with packages whose peer dependencies still specify `graphql@16` (such as `@hono/graphql-server` or `apollo-explorer`), add `overrides: { graphql: "^17.1.0" }` in `pnpm-workspace.yaml` (or `package.json`) to ensure only a single `graphql` instance is installed.

---

## Installation

```bash
pnpm add pothos-prisma-generator @pothos/core @pothos/plugin-prisma-next @prisma/orm-postgres graphql
```

---

## Quick Start

### 1. Initialize Prisma ORM 8 Client

```typescript
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./prisma/contract.js";
import contractJson from "./prisma/contract.json" with { type: "json" };

export const contract = contractFromJson<Contract>(contractJson);
export const db = postgres({
  contract,
  url: process.env.DATABASE_URL!,
});
```

### 2. Configure Pothos SchemaBuilder

```typescript
import SchemaBuilder from "@pothos/core";
import PrismaNextPlugin from "@pothos/plugin-prisma-next";
import PothosPrismaGeneratorPlugin, { isOperation } from "pothos-prisma-generator";
import { contract, db } from "./prisma/db.js";

export interface Context {
  user?: { id: string; name: string; roles: string[] };
}

export const builder = new SchemaBuilder<{
  PrismaContract: typeof contract;
  Context: Context;
}>({
  plugins: [PrismaNextPlugin, PothosPrismaGeneratorPlugin],
  prisma: {
    client: db,
  },
  pothosPrismaGenerator: {
    // 1. Model selection
    use: { exclude: ["InternalLog"] },

    // 2. Global defaults
    all: {
      executable: ({ ctx, operation }) => {
        if (isOperation("mutation", operation)) {
          return !!ctx.user;
        }
        return true;
      },
      inputFields: () => ({ exclude: ["createdAt", "updatedAt"] }),
      limit: () => 50,
      depthLimit: () => 5,
      orderBy: () => ({ createdAt: "desc" }),
    },

    // 3. Per-model overrides
    models: {
      User: {
        customFields: (t) => ({
          displayLabel: t.string({
            select: ["name", "email"],
            resolve: (user) => `${user.name} <${user.email}>`,
          }),
        }),
      },
      Post: {
        where: ({ ctx, operation }) => {
          if (isOperation("query", operation)) {
            return {
              OR: [
                { published: { eq: true } },
                ...(ctx.user ? [{ authorId: { eq: ctx.user.id } }] : []),
              ],
            };
          }
          return { authorId: { eq: ctx.user?.id } };
        },
        inputData: ({ ctx }) => ({ authorId: ctx.user?.id }),
        aliases: () => ({
          singular: "Article",
          operations: {
            findMany: "listArticles",
            count: "countArticles",
          },
        }),
      },
    },
  },
});

export const schema = builder.toSchema();
```

---

## Configuration Reference

Rules are applied in order: `use` → `all` → `models[ModelName]`.

| Option | Arguments | Return Type | Description |
| :--- | :--- | :--- | :--- |
| `fields` | `{ modelName }` | `{ include?: string[] } \| { exclude?: string[] }` | Output fields exposed on the GraphQL object type |
| `inputFields` | `{ modelName, operation }` | `{ include?: string[] } \| { exclude?: string[] }` | Fields exposed on `Create` / `Update` input types (`operation`: `"create" \| "update"`; primary keys are excluded from `Update` by default) |
| `operations` | `{ modelName }` | `{ include?: Operation[], exclude?: Operation[] }` | CRUD operations generated for the model |
| `aliases` | `{ modelName }` | `{ singular?, plural?, operations? }` | Customize GraphQL type and operation names |
| `customFields` | `t` (`PrismaObjectFieldBuilder`) | `Record<string, FieldRef>` | Add custom fields to the generated model object type |
| `executable` | `{ ctx, modelName, operation }` | `MaybePromise<boolean \| undefined>` | Authorization check (`false` throws `No permission`) |
| `where` | `{ ctx, modelName, operation }` | `MaybePromise<FilterObject \| undefined>` | Mandatory filter merged with client arguments |
| `limit` | `{ ctx, modelName, operation }` | `MaybePromise<number \| undefined>` | Maximum/default limit for `findMany` and to-many relations |
| `depthLimit` | `{ ctx, modelName, operation }` | `MaybePromise<number \| undefined>` | Maximum GraphQL selection depth (`Depth limit exceeded`) |
| `orderBy` | `{ ctx, modelName, operation }` | `MaybePromise<Record<string, "asc" \| "desc"> \| undefined>` | Default sort order when client omits `orderBy` |
| `inputData` | `{ ctx, modelName, operation }` | `MaybePromise<Record<string, unknown> \| undefined>` | Server-side values merged into mutation inputs |
| `fieldReadable` | `{ ctx, modelName, fieldName, parent }` | `MaybePromise<boolean \| undefined>` | Dynamic per-field read permission (`false` masks field as `null`) |
| `allowUnfilteredMutation` | — | `boolean` | Allow `update` / `delete` without any `where` filter (defaults to `false`) |
| `beforeExecute` | `{ ctx, modelName, operation, args }` | `MaybePromise<void>` | Lifecycle hook executed before an operation runs (e.g. validation, logging) |
| `afterExecute` | `{ ctx, modelName, operation, args, result }` | `MaybePromise<unknown>` | Lifecycle hook executed after an operation completes; non-`undefined` return replaces result |

### Operation Categories (`isOperation`)

- `find`: `findFirst`, `findMany`, `findUnique`
- `query`: `findFirst`, `findMany`, `findUnique`, `count`, `aggregate`
- `create`: `createOne`, `createMany`
- `upsert`: `upsertOne`
- `update`: `update`, `updateOne`
- `delete`: `delete`, `deleteOne`
- `mutation`: `createOne`, `createMany`, `upsertOne`, `update`, `updateOne`, `delete`, `deleteOne`
- `all`: all operations

---

## License

MIT
