import { describe, expect, it } from "vitest";
import { createTestExecutor } from "../libs/test-tools.js";

describe("Queries (findMany, findFirst, count, filters, relations)", () => {
  const { executeQuery } = createTestExecutor();

  it("findManyUser returns seeded users with relations and relationCount", async () => {
    const { data, errors } = await executeQuery<{
      findManyUser: {
        id: string;
        name: string;
        email: string;
        role: string;
        postsCount: number;
        posts: { id: string; title: string }[];
      }[];
    }>(`
      query {
        findManyUser(orderBy: [{ name: Asc }]) {
          id
          name
          email
          role
          postsCount
          posts(limit: 3, orderBy: [{ title: Asc }]) {
            id
            title
          }
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.findManyUser).toHaveLength(2);
    expect(data?.findManyUser[0]?.name).toBe("admin");
    expect(data?.findManyUser[0]?.role).toBe("ADMIN");
    expect(data?.findManyUser[0]?.postsCount).toBe(0);
    expect(data?.findManyUser[1]?.name).toBe("example");
    expect(data?.findManyUser[1]?.postsCount).toBe(30);
    expect(data?.findManyUser[1]?.posts).toHaveLength(3);
    expect(data?.findManyUser[1]?.posts[0]?.title).toBe("Post01");
  });

  it("findFirstPost with where, orderBy, offset", async () => {
    const { data, errors } = await executeQuery<{
      findFirstPost: {
        title: string;
        published: boolean;
        author: { name: string } | null;
      } | null;
    }>(`
      query {
        findFirstPost(
          where: { published: { eq: true } }
          orderBy: [{ title: Desc }]
          offset: 1
        ) {
          title
          published
          author {
            name
          }
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.findFirstPost).not.toBeNull();
    expect(data?.findFirstPost?.published).toBe(true);
    expect(data?.findFirstPost?.author?.name).toBe("example");
  });

  it("countPost with where filters", async () => {
    const { data, errors } = await executeQuery<{
      all: number;
      published: number;
      unpublished: number;
    }>(`
      query {
        all: countPost
        published: countPost(where: { published: { eq: true } })
        unpublished: countPost(where: { published: { eq: false } })
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.all).toBe(30);
    expect((data?.published ?? 0) + (data?.unpublished ?? 0)).toBe(30);
    expect(data?.unpublished).toBe(8);
  });

  it("supports string operators (contains, icontains, startsWith, endsWith, notContains)", async () => {
    const { data, errors } = await executeQuery<{
      startsWith: { title: string }[];
      endsWith: { title: string }[];
      icontains: { title: string }[];
      notContains: { title: string }[];
    }>(`
      query {
        startsWith: findManyPost(where: { title: { startsWith: "Post0" } }) {
          title
        }
        endsWith: findManyPost(where: { title: { endsWith: "05" } }) {
          title
        }
        icontains: findManyPost(where: { title: { icontains: "post01" } }) {
          title
        }
        notContains: findManyPost(where: { title: { notContains: "Post1" } }) {
          title
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.startsWith).toHaveLength(9);
    expect(data?.endsWith).toHaveLength(1);
    expect(data?.endsWith[0]?.title).toBe("Post05");
    expect(data?.icontains).toHaveLength(1);
    expect(data?.icontains[0]?.title).toBe("Post01");
    expect(data?.notContains).toHaveLength(20);
  });

  it("supports logical operators (AND, OR, NOT) and relation filtering", async () => {
    const { data, errors } = await executeQuery<{
      logical: { title: string }[];
      byAuthor: { title: string }[];
      usersWithPublishedPosts: { name: string }[];
    }>(`
      query {
        logical: findManyPost(
          where: {
            AND: [
              { OR: [{ title: { eq: "Post01" } }, { title: { eq: "Post02" } }] }
              { NOT: { title: { eq: "Post01" } } }
            ]
          }
        ) {
          title
        }
        byAuthor: findManyPost(
          where: { author: { email: { eq: "example@example.com" } } }
          limit: 5
        ) {
          title
        }
        usersWithPublishedPosts: findManyUser(
          where: { posts: { published: { eq: true } } }
        ) {
          name
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.logical).toHaveLength(1);
    expect(data?.logical[0]?.title).toBe("Post02");
    expect(data?.byAuthor).toHaveLength(5);
    expect(data?.usersWithPublishedPosts).toHaveLength(1);
    expect(data?.usersWithPublishedPosts[0]?.name).toBe("example");
  });

  it("supports enum and scalar array fields (TypeTest)", async () => {
    const { data, errors } = await executeQuery<{
      findManyTypeTest: { id: string; role: string; scalarList: string[] }[];
    }>(`
      query {
        findManyTypeTest(where: { role: { eq: ADMIN } }) {
          id
          role
          scalarList
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.findManyTypeTest).toHaveLength(1);
    expect(data?.findManyTypeTest[0]?.role).toBe("ADMIN");
    expect(data?.findManyTypeTest[0]?.scalarList).toEqual(["admin1", "admin2"]);
  });

  it("supports relationCount with where filter", async () => {
    const { data, errors } = await executeQuery<{
      findFirstUser: {
        name: string;
        publishedCount: number;
        totalCount: number;
      } | null;
    }>(`
      query {
        findFirstUser(where: { email: { eq: "example@example.com" } }) {
          name
          publishedCount: postsCount(where: { published: { eq: true } })
          totalCount: postsCount
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.findFirstUser?.totalCount).toBe(30);
    expect(data?.findFirstUser?.publishedCount).toBe(22);
  });

  it("supports multiple string operators on the same field, null eq/ne, DateTime filters, and null orderBy items", async () => {
    const { data, errors } = await executeQuery<{
      combined: { title: string }[];
      nullAuthor: { id: string }[];
      nonNullAuthor: { id: string }[];
      recentPosts: { id: string }[];
      futurePosts: { id: string }[];
      nullOrder: { title: string }[];
    }>(`
      query {
        combined: findManyPost(
          where: { title: { startsWith: "Post0", endsWith: "5" } }
        ) {
          title
        }
        nullAuthor: findManyPost(where: { authorId: { eq: null } }) {
          id
        }
        nonNullAuthor: findManyPost(
          where: { authorId: { ne: null } }
          limit: 5
        ) {
          id
        }
        recentPosts: findManyPost(
          where: { createdAt: { gte: "2000-01-01T00:00:00.000Z" } }
          limit: 5
        ) {
          id
        }
        futurePosts: findManyPost(
          where: { createdAt: { gte: "2099-01-01T00:00:00.000Z" } }
        ) {
          id
        }
        nullOrder: findManyPost(orderBy: [{ title: null }, { title: Asc }], limit: 1) {
          title
        }
      }
    `);

    expect(errors).toBeUndefined();
    expect(data?.combined).toEqual([{ title: "Post05" }]);
    expect(data?.nullAuthor).toHaveLength(0);
    expect(data?.nonNullAuthor).toHaveLength(5);
    expect(data?.recentPosts).toHaveLength(5);
    expect(data?.futurePosts).toHaveLength(0);
    expect(data?.nullOrder).toEqual([{ title: "Post01" }]);
  });
});
