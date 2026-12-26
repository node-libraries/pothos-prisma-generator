import crypto from "node:crypto";
import { printSchema } from "graphql";
import { isOperation } from "pothos-prisma-generator";
import { describe, expect, it } from "vitest";
import { createTestExecutor } from "../libs/test-tools.js";

describe("Configuration (use, all, models, aliases, customFields, permissions)", () => {
  it("supports use.exclude and use.include", () => {
    const { schema } = createTestExecutor({
      use: { exclude: ["TypeTest", "PostCategory"] },
    });
    const sdl = printSchema(schema);
    expect(sdl).toContain("type User");
    expect(sdl).toContain("type Post");
    expect(sdl).not.toContain("type TypeTest");
    expect(sdl).not.toContain("type PostCategory");
  });

  it("supports aliases (singular, plural, operations)", async () => {
    const { schema, executeQuery } = createTestExecutor({
      models: {
        Post: {
          aliases: () => ({
            singular: "Article",
            operations: {
              findMany: "listArticles",
              count: "countArticles",
            },
          }),
        },
      },
    });
    const sdl = printSchema(schema);
    expect(sdl).toContain("type Article");
    expect(sdl).toContain("listArticles(");
    expect(sdl).toContain("countArticles(");

    const { data, errors } = await executeQuery<{
      listArticles: { title: string }[];
      countArticles: number;
    }>(`
      query {
        listArticles(limit: 2) {
          title
        }
        countArticles
      }
    `);
    expect(errors).toBeUndefined();
    expect(data?.listArticles).toHaveLength(2);
    expect(data?.countArticles).toBe(30);
  });

  it("supports customFields on models", async () => {
    const { executeQuery } = createTestExecutor({
      models: {
        User: {
          customFields: (t) => ({
            displayLabel: t.string({
              select: ["name", "email"],
              resolve: (user) => `${user.name} <${user.email}>`,
            }),
          }),
        },
      },
    });

    const { data, errors } = await executeQuery<{
      findManyUser: { displayLabel: string }[];
    }>(`
      query {
        findManyUser(orderBy: [{ name: Asc }]) {
          displayLabel
        }
      }
    `);
    expect(errors).toBeUndefined();
    expect(data?.findManyUser).toEqual([
      { displayLabel: "admin <admin@example.com>" },
      { displayLabel: "example <example@example.com>" },
    ]);
  });

  it("supports executable, where, limit, depthLimit, orderBy, and async callbacks", async () => {
    const { executeQuery } = createTestExecutor({
      all: {
        executable: async ({ ctx, operation }) => {
          if (isOperation("mutation", operation)) {
            return !!ctx.user;
          }
          return true;
        },
        depthLimit: async () => 2,
      },
      models: {
        Post: {
          limit: async () => 5,
          where: async ({ ctx }) => {
            if (!ctx.user) return { published: { eq: true } };
            return undefined;
          },
          orderBy: async () => ({ title: "desc" }),
        },
      },
    });

    // Unauthenticated mutation is rejected
    const unauthMut = await executeQuery(`
      mutation {
        createOneCategory(input: { id: "x", name: "x" }) {
          id
        }
      }
    `);
    expect(unauthMut.errors?.[0]?.message).toContain("No permission");

    // Limit capped to 5, filtered to published=true, default orderBy title desc
    const guestQuery = await executeQuery<{
      findManyPost: { title: string; published: boolean }[];
    }>(`
      query {
        findManyPost(limit: 100) {
          title
          published
        }
      }
    `);
    expect(guestQuery.errors).toBeUndefined();
    expect(guestQuery.data?.findManyPost).toHaveLength(5);
    expect(guestQuery.data?.findManyPost.every((p) => p.published)).toBe(true);
    expect(guestQuery.data?.findManyPost[0]?.title).toBe("Post30");

    // Depth limit exceeded (depth 3 > 2)
    const deepQuery = await executeQuery(`
      query {
        findManyUser {
          id
          posts {
            id
          }
        }
      }
    `);
    expect(deepQuery.errors?.[0]?.message).toContain("Depth limit exceeded");
  });

  it("supports fields, inputFields, operations, and inputData injection", async () => {
    const { schema, executeQuery } = createTestExecutor({
      models: {
        Category: {
          fields: () => ({ exclude: ["updatedAt"] }),
          inputFields: () => ({ exclude: ["createdAt", "updatedAt"] }),
          operations: () => ({ include: ["createOne", "delete", "findFirst"] }),
          inputData: async ({ ctx }) => ({
            name: `Injected-${ctx.user?.name ?? "anon"}`,
          }),
        },
      },
    });

    const sdl = printSchema(schema);
    expect(sdl).not.toContain("findManyCategory");
    expect(sdl).toContain("createOneCategory");

    const id = crypto.randomUUID();
    const res = await executeQuery<{
      createOneCategory: { id: string; name: string };
    }>(
      `
      mutation ($id: String!) {
        createOneCategory(input: { id: $id, name: "ClientName" }) {
          id
          name
        }
      }
    `,
      { id },
      { user: { id: "u1", name: "Alice", roles: ["USER"] } },
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.createOneCategory).toEqual({
      id,
      name: "Injected-Alice",
    });

    // cleanup
    await executeQuery(
      `mutation ($id: String!) { deleteCategory(where: { id: { eq: $id } }) { id } }`,
      { id },
    );
  });

  it("prevents client relation.set from overriding server inputData", async () => {
    const { executeQuery } = createTestExecutor({
      models: {
        Post: {
          inputData: ({ ctx }) => ({ authorId: ctx.user?.id }),
        },
      },
    });

    const users = await executeQuery<{
      findManyUser: { id: string; name: string }[];
    }>(`query { findManyUser(orderBy: [{ name: Asc }]) { id name } }`);
    const adminId = users.data?.findManyUser[0]?.id ?? "";
    const exampleId = users.data?.findManyUser[1]?.id ?? "";
    const postId = crypto.randomUUID();

    const created = await executeQuery<{
      createOnePost: { id: string; authorId: string | null };
    }>(
      `
      mutation ($input: PostCreate!) {
        createOnePost(input: $input) {
          id
          authorId
        }
      }
    `,
      {
        input: {
          authorId: exampleId,
          id: postId,
          title: "ProtectedPost",
          author: { set: { id: exampleId } },
        },
      },
      { user: { id: adminId, name: "admin", roles: ["ADMIN"] } },
    );

    expect(created.errors).toBeUndefined();
    expect(created.data?.createOnePost.authorId).toBe(adminId);

    await executeQuery(
      `mutation ($id: String!) { deletePost(where: { id: { eq: $id } }) { id } }`,
      { id: postId },
    );
  });

  it("enforces executable and where permissions on to-one relations and upsertOne", async () => {
    const { executeQuery } = createTestExecutor({
      models: {
        User: {
          where: ({ ctx }) =>
            ctx.user ? { id: { eq: ctx.user.id } } : { role: { eq: "ADMIN" } },
        },
        Post: {
          where: ({ ctx }) =>
            ctx.user ? { authorId: { eq: ctx.user.id } } : undefined,
        },
      },
    });

    // Post.author points to "example" (role: USER), so guest with User.where(role=ADMIN) sees null
    const postWithAuthor = await executeQuery<{
      findFirstPost: { id: string; author: { id: string } | null } | null;
    }>(`
      query {
        findFirstPost(orderBy: [{ title: Asc }]) {
          id
          author {
            id
          }
        }
      }
    `);
    expect(postWithAuthor.errors).toBeUndefined();
    expect(postWithAuthor.data?.findFirstPost?.author).toBeNull();

    // upsertOne on an existing post owned by another user must be rejected
    const existingPostId = postWithAuthor.data?.findFirstPost?.id ?? "";
    const upsertDenied = await executeQuery(
      `
      mutation ($id: String!) {
        upsertOnePost(input: { id: $id, title: "Hijacked" }) {
          id
        }
      }
    `,
      { id: existingPostId },
      { user: { id: "other-user-id", name: "other", roles: ["USER"] } },
    );
    expect(upsertDenied.errors?.[0]?.message).toContain("No permission");
  });

  it("builds schema cleanly when a related model has no operations", () => {
    const { schema } = createTestExecutor({
      models: {
        Category: {
          operations: () => ({ include: [] }),
        },
      },
    });
    const sdl = printSchema(schema);
    expect(sdl).toContain("input CategoryWhere");
  });

  it("blocks unfiltered update/delete by default and supports fieldReadable masking", async () => {
    const { executeQuery } = createTestExecutor({
      models: {
        User: {
          fieldReadable: ({ ctx, fieldName }) => {
            if (fieldName === "email") {
              return ctx.user?.roles.includes("ADMIN") ?? false;
            }
            return true;
          },
        },
      },
    });

    // Unfiltered update/delete are rejected by default
    const unfilteredUpdate = await executeQuery(`
      mutation {
        updateCategory(input: { name: "Oops" }) {
          id
        }
      }
    `);
    expect(unfilteredUpdate.errors?.[0]?.message).toContain(
      "Where filter is required for update",
    );

    const unfilteredDelete = await executeQuery(`
      mutation {
        deleteCategory {
          id
        }
      }
    `);
    expect(unfilteredDelete.errors?.[0]?.message).toContain(
      "Where filter is required for delete",
    );

    // Guest sees masked (null) email
    const guestUsers = await executeQuery<{
      findManyUser: { name: string; email: string | null }[];
    }>(`query { findManyUser(orderBy: [{ name: Asc }]) { name email } }`);
    expect(guestUsers.errors).toBeUndefined();
    expect(guestUsers.data?.findManyUser).toEqual([
      { name: "admin", email: null },
      { name: "example", email: null },
    ]);

    // Admin sees real email
    const adminUsers = await executeQuery<{
      findManyUser: { name: string; email: string | null }[];
    }>(
      `query { findManyUser(orderBy: [{ name: Asc }]) { name email } }`,
      {},
      { user: { id: "u1", name: "admin", roles: ["ADMIN"] } },
    );
    expect(adminUsers.errors).toBeUndefined();
    expect(adminUsers.data?.findManyUser).toEqual([
      { name: "admin", email: "admin@example.com" },
      { name: "example", email: "example@example.com" },
    ]);
  });

  it("supports beforeExecute and afterExecute lifecycle hooks", async () => {
    const events: string[] = [];
    const { executeQuery } = createTestExecutor({
      models: {
        Category: {
          beforeExecute: async ({ operation, args }) => {
            events.push(`before:${operation}`);
            if (
              operation === "createOne" &&
              (args.input as { name?: string })?.name === "FORBIDDEN"
            ) {
              throw new Error("Invalid category name");
            }
          },
          afterExecute: async ({ operation, result }) => {
            events.push(`after:${operation}`);
            if (operation === "count" && typeof result === "number") {
              return result + 100;
            }
            return undefined;
          },
        },
      },
    });

    const rejected = await executeQuery(`
      mutation {
        createOneCategory(input: { id: "bad", name: "FORBIDDEN" }) {
          id
        }
      }
    `);
    expect(rejected.errors?.[0]?.message).toContain("Invalid category name");
    expect(events).toEqual(["before:createOne"]);

    const countRes = await executeQuery<{ countCategory: number }>(
      `query { countCategory }`,
    );
    expect(countRes.errors).toBeUndefined();
    expect(countRes.data?.countCategory).toBeGreaterThanOrEqual(100);
    expect(events).toEqual(["before:createOne", "before:count", "after:count"]);
  });

  it("lazily registers used scalars, excludes primary keys from Update by default, and omits order operators on enums", () => {
    const { schema } = createTestExecutor({
      models: {
        Category: {
          inputFields: ({ operation }) =>
            operation === "create"
              ? { exclude: ["createdAt", "updatedAt"] }
              : { exclude: ["createdAt", "updatedAt"] },
        },
      },
    });
    const sdl = printSchema(schema);

    // DateTime is used, but BigInt / Decimal / Json / Bytes / Date are not used in contract.prisma
    expect(sdl).toContain("scalar DateTime");
    expect(sdl).not.toContain("scalar BigInt");
    expect(sdl).not.toContain("scalar Decimal");
    expect(sdl).not.toContain("scalar Json");
    expect(sdl).not.toContain("scalar Bytes");

    // CategoryUpdate excludes primary key `id` by default, while CategoryCreate keeps it
    const createBlock = sdl.match(/input CategoryCreate \{[\s\S]*?\}/)?.[0] ?? "";
    const updateBlock = sdl.match(/input CategoryUpdate \{[\s\S]*?\}/)?.[0] ?? "";
    expect(createBlock).toContain("id: String!");
    expect(updateBlock).not.toContain("id:");

    // Enum operator omits gt/gte/lt/lte
    const roleOpBlock =
      sdl.match(/input RoleInputOperator \{[\s\S]*?\}/)?.[0] ?? "";
    expect(roleOpBlock).toContain("eq: Role");
    expect(roleOpBlock).not.toContain("gt:");
    expect(roleOpBlock).not.toContain("lte:");
  });
});
