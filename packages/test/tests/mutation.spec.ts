import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTestExecutor } from "../libs/test-tools.js";

describe("Mutations (createOne, createMany, upsertOne, update, delete)", () => {
  const { executeQuery } = createTestExecutor();

  it("createOne, update, upsertOne, and delete Category", async () => {
    const id = crypto.randomUUID();

    // createOne
    const created = await executeQuery<{
      createOneCategory: { id: string; name: string };
    }>(
      `
      mutation ($input: CategoryCreate!) {
        createOneCategory(input: $input) {
          id
          name
        }
      }
    `,
      { input: { id, name: "TestCat" } },
    );
    expect(created.errors).toBeUndefined();
    expect(created.data?.createOneCategory).toEqual({ id, name: "TestCat" });

    // update
    const updated = await executeQuery<{
      updateCategory: { id: string; name: string }[];
    }>(
      `
      mutation ($id: String!) {
        updateCategory(
          where: { id: { eq: $id } }
          input: { name: "TestCatUpdated" }
        ) {
          id
          name
        }
      }
    `,
      { id },
    );
    expect(updated.errors).toBeUndefined();
    expect(updated.data?.updateCategory).toEqual([
      { id, name: "TestCatUpdated" },
    ]);

    // upsertOne (existing -> updates)
    const upsertedExisting = await executeQuery<{
      upsertOneCategory: { id: string; name: string };
    }>(
      `
      mutation ($input: CategoryCreate!) {
        upsertOneCategory(input: $input) {
          id
          name
        }
      }
    `,
      { input: { id, name: "TestCatUpserted" } },
    );
    expect(upsertedExisting.errors).toBeUndefined();
    expect(upsertedExisting.data?.upsertOneCategory).toEqual({
      id,
      name: "TestCatUpserted",
    });

    // delete
    const deleted = await executeQuery<{
      deleteCategory: { id: string; name: string }[];
    }>(
      `
      mutation ($id: String!) {
        deleteCategory(where: { id: { eq: $id } }) {
          id
          name
        }
      }
    `,
      { id },
    );
    expect(deleted.errors).toBeUndefined();
    expect(deleted.data?.deleteCategory).toEqual([
      { id, name: "TestCatUpserted" },
    ]);

    // verify deleted
    const check = await executeQuery<{
      findFirstCategory: { id: string } | null;
    }>(
      `
      query ($id: String!) {
        findFirstCategory(where: { id: { eq: $id } }) {
          id
        }
      }
    `,
      { id },
    );
    expect(check.errors).toBeUndefined();
    expect(check.data?.findFirstCategory).toBeNull();
  });

  it("createMany and delete multiple records", async () => {
    const id1 = crypto.randomUUID();
    const id2 = crypto.randomUUID();

    const created = await executeQuery<{
      createManyCategory: { id: string; name: string }[];
    }>(
      `
      mutation ($input: [CategoryCreate!]!) {
        createManyCategory(input: $input) {
          id
          name
        }
      }
    `,
      {
        input: [
          { id: id1, name: "BulkCat1" },
          { id: id2, name: "BulkCat2" },
        ],
      },
    );
    expect(created.errors).toBeUndefined();
    expect(created.data?.createManyCategory).toHaveLength(2);

    const deleted = await executeQuery<{
      deleteCategory: { id: string }[];
    }>(
      `
      mutation ($ids: [String!]!) {
        deleteCategory(where: { id: { in: $ids } }) {
          id
        }
      }
    `,
      { ids: [id1, id2] },
    );
    expect(deleted.errors).toBeUndefined();
    expect(deleted.data?.deleteCategory).toHaveLength(2);
  });

  it("supports nested relation create and to-one relation set", async () => {
    const userId = crypto.randomUUID();
    const postId1 = crypto.randomUUID();
    const postId2 = crypto.randomUUID();

    const createdUser = await executeQuery<{
      createOneUser: {
        id: string;
        name: string;
        posts: { id: string; title: string }[];
      };
    }>(
      `
      mutation ($input: UserCreate!) {
        createOneUser(input: $input) {
          id
          name
          posts(orderBy: [{ title: Asc }]) {
            id
            title
          }
        }
      }
    `,
      {
        input: {
          id: userId,
          email: `nested-${userId}@example.com`,
          name: "NestedUser",
          posts: {
            create: [{ id: postId1, title: "NestedPost1" }],
          },
        },
      },
    );
    expect(createdUser.errors).toBeUndefined();
    expect(createdUser.data?.createOneUser.posts).toEqual([
      { id: postId1, title: "NestedPost1" },
    ]);

    // create Post with to-one author.set
    const createdPost = await executeQuery<{
      createOnePost: {
        id: string;
        title: string;
        author: { id: string; name: string } | null;
      };
    }>(
      `
      mutation ($input: PostCreate!) {
        createOnePost(input: $input) {
          id
          title
          author {
            id
            name
          }
        }
      }
    `,
      {
        input: {
          id: postId2,
          title: "LinkedPost",
          author: { set: { id: userId } },
        },
      },
    );
    expect(createdPost.errors).toBeUndefined();
    expect(createdPost.data?.createOnePost.author).toEqual({
      id: userId,
      name: "NestedUser",
    });

    // cleanup
    await executeQuery(
      `mutation ($ids: [String!]!) { deletePost(where: { id: { in: $ids } }) { id } }`,
      { ids: [postId1, postId2] },
    );
    await executeQuery(
      `mutation ($id: String!) { deleteUser(where: { id: { eq: $id } }) { id } }`,
      { id: userId },
    );
  });

  it("supports updateOne, deleteOne, and to-many connect/disconnect/set/delete", async () => {
    const userId = crypto.randomUUID();
    const postId1 = crypto.randomUUID();
    const postId2 = crypto.randomUUID();
    const postId3 = crypto.randomUUID();

    // Create user and orphan posts
    await executeQuery(
      `
      mutation ($user: UserCreate!, $posts: [PostCreate!]!) {
        createOneUser(input: $user) { id }
        createManyPost(input: $posts) { id }
      }
    `,
      {
        user: { id: userId, email: `rel-${userId}@example.com`, name: "RelUser" },
        posts: [
          { id: postId1, title: "RelPost1" },
          { id: postId2, title: "RelPost2" },
          { id: postId3, title: "RelPost3" },
        ],
      },
    );

    // updateOne with connect
    const connected = await executeQuery<{
      updateOneUser: {
        id: string;
        name: string;
        posts: { id: string }[];
      } | null;
    }>(
      `
      mutation ($id: String!, $p1: String!, $p2: String!) {
        updateOneUser(
          where: { id: $id }
          input: { name: "RelUserUpdated", posts: { connect: [{ id: $p1 }, { id: $p2 }] } }
        ) {
          id
          name
          posts(orderBy: [{ title: Asc }]) { id }
        }
      }
    `,
      { id: userId, p1: postId1, p2: postId2 },
    );
    expect(connected.errors).toBeUndefined();
    expect(connected.data?.updateOneUser?.name).toBe("RelUserUpdated");
    expect(connected.data?.updateOneUser?.posts).toEqual([
      { id: postId1 },
      { id: postId2 },
    ]);

    // updateOne with disconnect (removes p1)
    const disconnected = await executeQuery<{
      updateOneUser: { posts: { id: string }[] } | null;
    }>(
      `
      mutation ($id: String!, $p1: String!) {
        updateOneUser(
          where: { id: $id }
          input: { posts: { disconnect: [{ id: $p1 }] } }
        ) {
          posts(orderBy: [{ title: Asc }]) { id }
        }
      }
    `,
      { id: userId, p1: postId1 },
    );
    expect(disconnected.errors).toBeUndefined();
    expect(disconnected.data?.updateOneUser?.posts).toEqual([{ id: postId2 }]);

    // updateOne with true set (replaces p2 with p3)
    const replaced = await executeQuery<{
      updateOneUser: { posts: { id: string }[] } | null;
    }>(
      `
      mutation ($id: String!, $p3: String!) {
        updateOneUser(
          where: { id: $id }
          input: { posts: { set: [{ id: $p3 }] } }
        ) {
          posts(orderBy: [{ title: Asc }]) { id }
        }
      }
    `,
      { id: userId, p3: postId3 },
    );
    expect(replaced.errors).toBeUndefined();
    expect(replaced.data?.updateOneUser?.posts).toEqual([{ id: postId3 }]);

    // updateOne with nested delete (deletes p3)
    const nestedDeleted = await executeQuery<{
      updateOneUser: { posts: { id: string }[] } | null;
    }>(
      `
      mutation ($id: String!, $p3: String!) {
        updateOneUser(
          where: { id: $id }
          input: { posts: { delete: [{ id: $p3 }] } }
        ) {
          posts { id }
        }
      }
    `,
      { id: userId, p3: postId3 },
    );
    expect(nestedDeleted.errors).toBeUndefined();
    expect(nestedDeleted.data?.updateOneUser?.posts).toEqual([]);

    // deleteOne returns deleted user, and second deleteOne returns null
    const deletedOne = await executeQuery<{
      deleteOneUser: { id: string; name: string } | null;
    }>(
      `mutation ($id: String!) { deleteOneUser(where: { id: $id }) { id name } }`,
      { id: userId },
    );
    expect(deletedOne.errors).toBeUndefined();
    expect(deletedOne.data?.deleteOneUser).toEqual({
      id: userId,
      name: "RelUserUpdated",
    });

    const deletedAgain = await executeQuery<{
      deleteOneUser: { id: string } | null;
    }>(
      `mutation ($id: String!) { deleteOneUser(where: { id: $id }) { id } }`,
      { id: userId },
    );
    expect(deletedAgain.errors).toBeUndefined();
    expect(deletedAgain.data?.deleteOneUser).toBeNull();

    // cleanup remaining orphan posts
    await executeQuery(
      `mutation ($ids: [String!]!) { deletePost(where: { id: { in: $ids } }) { id } }`,
      { ids: [postId1, postId2] },
    );
  });
});
