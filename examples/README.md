# Pothos Prisma Generator Sample

A sample GraphQL API project built with **Hono**, **Pothos**, **Prisma ORM 8** (`@prisma/orm-postgres` + `@pothos/plugin-prisma-next`), and **`pothos-prisma-generator`**.

## Features

- **Automatic Schema Generation**: Generates GraphQL CRUD operations (`findMany`, `findFirst`, `findUnique`, `count`, `aggregate`, `createOne`, `createMany`, `upsertOne`, `update`, `updateOne`, `delete`, `deleteOne`) directly from `prisma/contract.prisma` / `prisma/contract.json`.
- **Row-Level Security & RBAC**: Uses `executable`, `where`, `inputData`, and `depthLimit` to enforce authentication and per-user data isolation.
- **JWT Cookie Authentication**: Provides `signIn`, `signOut`, and `me` mutations using HTTP-only JWT cookies (`jose`).
- **Interactive API Explorer**: Serves Apollo Explorer at `http://localhost:3000` with auto-generated sample queries (`graphql-auto-query`).

## Project Structure

```
examples/
├── docker/
│   └── docker-compose.yml   # PostgreSQL container (port 35432)
├── prisma/
│   └── contract.prisma      # Prisma ORM 8 contract schema
├── src/
│   ├── index.ts             # Hono server, JWT auth middleware, Apollo Explorer
│   ├── builder.ts           # Pothos SchemaBuilder + pothos-prisma-generator config
│   ├── context.ts           # Hono context types
│   ├── prisma/
│   │   ├── contract.json    # Emitted contract JSON
│   │   └── contract.d.ts    # Emitted contract TypeScript types
│   └── db/
│       └── client.ts        # Prisma ORM 8 client initialization
├── tools/
│   ├── emitContract.mts     # Emit contract.json & contract.d.ts
│   ├── pushSchema.mts       # Reset & push SQL schema to PostgreSQL
│   ├── seed.ts              # Seed initial users, categories, and posts
│   └── exportSchema.ts      # Export GraphQL SDL to document/schema.graphql
├── .env.example
├── package.json
└── tsconfig.json
```

## Setup & Development

1. **Install dependencies** (from the repository root):
   ```sh
   pnpm install
   ```

2. **Configure environment variables** (optional — defaults work with the included Docker Compose):
   ```sh
   cp examples/.env.example examples/.env
   ```

3. **Start PostgreSQL, emit contract, push schema, seed data, and start the dev server**:
   ```sh
   pnpm --filter pothos-prisma-generator-sample run dev
   ```

   Open `http://localhost:3000` in your browser to explore the GraphQL API with Apollo Explorer.

## Available Scripts

Run with `pnpm --filter pothos-prisma-generator-sample run <script>` (or from `examples/`):

- `dev`: Starts Docker PostgreSQL, resets & seeds the DB, and starts the Hono dev server with watch mode.
- `dev:docker`: Starts PostgreSQL via Docker Compose on port `35432`.
- `prisma:emit`: Emits `prisma/contract.json` and `prisma/contract.d.ts` from `prisma/contract.prisma`.
- `prisma:push`: Recreates PostgreSQL tables matching the contract.
- `prisma:seed`: Seeds sample users (`admin@example.com`, `user@example.com`), categories, and posts.
- `prisma:reset`: Runs `prisma:emit`, `prisma:push`, and `prisma:seed`.
- `graphql-schema`: Exports the generated GraphQL schema to `document/schema.graphql`.
- `build`: Compiles TypeScript into `dist/`.
- `start`: Runs the compiled server (`node dist/index.js`).

## Example Operations

### Sign In (sets HTTP-only JWT cookie)

```graphql
mutation {
  signIn(email: "user@example.com") {
    id
    email
    name
    role
  }
}
```

### Query Published Posts (or Your Own Drafts When Signed In)

```graphql
query {
  findManyPost(
    where: { published: { eq: true } }
    orderBy: [{ createdAt: Desc }]
  ) {
    id
    title
    content
    createdAt
    author {
      name
    }
  }
}
```

### Aggregate Posts

```graphql
query {
  aggregatePost(where: { published: { eq: true } }) {
    count
    min {
      title
    }
    max {
      title
    }
  }
}
```

### Create a Post (Authenticated — `authorId` is injected automatically)

```graphql
mutation {
  createOnePost(
    input: {
      id: "00000000-0000-0000-0000-000000000001"
      title: "Hello Prisma ORM 8"
      content: "Generated with pothos-prisma-generator"
      published: true
    }
  ) {
    id
    title
    author {
      name
    }
  }
}
```
