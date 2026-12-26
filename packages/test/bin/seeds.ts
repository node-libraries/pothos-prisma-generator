import crypto from "node:crypto";
import { createPrismaClient } from "../libs/client.js";

const db = createPrismaClient();

const formatNumber = (num: number) => num.toString().padStart(2, "0");

async function main() {
  try {
    const existingUsers = await db.orm.public.User.all();
    let users = existingUsers;
    if (users.length === 0) {
      users = await db.orm.public.User.createAll([
        {
          id: crypto.randomUUID(),
          name: "admin",
          email: "admin@example.com",
          role: "ADMIN",
        },
        {
          id: crypto.randomUUID(),
          name: "example",
          email: "example@example.com",
          role: "USER",
        },
      ]);
    }

    let categories = await db.orm.public.Category.all();
    if (categories.length === 0) {
      categories = await db.orm.public.Category.createAll(
        Array.from({ length: 10 }, (_, i) => ({
          id: crypto.randomUUID(),
          name: `Category${formatNumber(i + 1)}`,
        })),
      );
    }

    const existingPosts = await db.orm.public.Post.all();
    if (existingPosts.length === 0) {
      const posts = await db.orm.public.Post.createAll(
        Array.from({ length: 30 }, (_, i) => ({
          id: crypto.randomUUID(),
          title: `Post${formatNumber(i + 1)}`,
          content: `Post${formatNumber(i + 1)} content`,
          authorId: users[1]!.id,
          published: i % 4 !== 0,
        })),
      );

      const postCategories: { postId: string; categoryId: string }[] = [];
      for (let i = 0; i < posts.length; i++) {
        const c1 = categories[i % 2]!.id;
        const c2 = categories[i % 10]!.id;
        postCategories.push({ postId: posts[i]!.id, categoryId: c1 });
        if (c2 !== c1) {
          postCategories.push({ postId: posts[i]!.id, categoryId: c2 });
        }
      }
      await db.orm.public.PostCategory.createAll(postCategories);
    }

    const existingTypeTests = await db.orm.public.TypeTest.all();
    if (existingTypeTests.length === 0) {
      await db.orm.public.TypeTest.createAll([
        {
          id: crypto.randomUUID(),
          role: "USER",
          scalarList: ["item1", "item2", "item3"],
        },
        {
          id: crypto.randomUUID(),
          role: "ADMIN",
          scalarList: ["admin1", "admin2"],
        },
        {
          id: crypto.randomUUID(),
          role: "USER",
          scalarList: [],
        },
      ]);
    }

    console.log("Seeded database successfully");
  } finally {
    await db.close();
  }
}

await main();
