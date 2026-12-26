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

- **Queries**: `findMany<Model>`, `findFirst<Model>`, `count<Model>`
- **Mutations**: `createOne<Model>`, `createMany<Model>`, `upsertOne<Model>`, `update<Model>`, `delete<Model>`
- **Relations**: Automatic 1-to-1 / N-to-1 / 1-to-many relation fields with nested filtering, sorting, pagination, and `<relation>Count` fields
- **Advanced Filtering**: `AND`, `OR`, `NOT`, `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `like`, `notLike`, `ilike`, `notIlike`, `contains`, `notContains`, `startsWith`, `endsWith`, `icontains`, `notIcontains`, `istartsWith`, `iendsWith`, `isNull`, `isNotNull`, and relation filters
- **Layered Type-Safe Configuration**: `use` (model selection), `all` (global defaults), `models` (per-model overrides)
- **Custom Fields**: Add computed or custom fields directly via `customFields`
- **Async Callbacks**: `executable`, `where`, `limit`, `depthLimit`, `orderBy`, and `inputData` all support `Promise` return values
- **Built-in Scalars**: Auto-registers `BigInt`, `Date`, `DateTime`, `Bytes`, `Json`, and `Decimal`

---

## Requirements

- **Node.js**: `22.20+` or `24.11+`
- **TypeScript**: `>=5.9`
- **Prisma ORM 8**: `@prisma/orm-postgres` `^8.0.1` (with matching `@prisma/orm-*` peer dependencies)
- **Pothos**: `@pothos/core` `^4.18.2`, `@pothos/plugin-prisma-next` `^0.2.0`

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
| `inputFields` | `{ modelName }` | `{ include?: string[] } \| { exclude?: string[] }` | Fields exposed on `Create` / `Update` input types |
| `operations` | `{ modelName }` | `{ include?: Operation[], exclude?: Operation[] }` | CRUD operations generated for the model |
| `aliases` | `{ modelName }` | `{ singular?, plural?, operations? }` | Customize GraphQL type and operation names |
| `customFields` | `t` (`PrismaObjectFieldBuilder`) | `Record<string, FieldRef>` | Add custom fields to the generated model object type |
| `executable` | `{ ctx, modelName, operation }` | `MaybePromise<boolean \| undefined>` | Authorization check (`false` throws `No permission`) |
| `where` | `{ ctx, modelName, operation }` | `MaybePromise<FilterObject \| undefined>` | Mandatory filter merged with client arguments |
| `limit` | `{ ctx, modelName, operation }` | `MaybePromise<number \| undefined>` | Maximum/default limit for `findMany` and to-many relations |
| `depthLimit` | `{ ctx, modelName, operation }` | `MaybePromise<number \| undefined>` | Maximum GraphQL selection depth (`Depth limit exceeded`) |
| `orderBy` | `{ ctx, modelName, operation }` | `MaybePromise<Record<string, "asc" \| "desc"> \| undefined>` | Default sort order when client omits `orderBy` |
| `inputData` | `{ ctx, modelName, operation }` | `MaybePromise<Record<string, unknown> \| undefined>` | Server-side values merged into mutation inputs |

### Operation Categories (`isOperation`)

- `find`: `findFirst`, `findMany`
- `query`: `findFirst`, `findMany`, `count`
- `create`: `createOne`, `createMany`
- `upsert`: `upsertOne`
- `update`: `update`
- `delete`: `delete`
- `mutation`: `createOne`, `createMany`, `upsertOne`, `update`, `delete`
- `all`: all operations

---

## License

MIT
