import "dotenv/config";
import crypto from "node:crypto";
import { all } from "@prisma/orm-family-sql/orm-client";
import { db } from "../src/db/client.js";

async function main() {
  // Clear existing data so seeding is idempotent
  await db.orm.public.PostToCategory.where(all()).deleteAll();
  await db.orm.public.Post.where(all()).deleteAll();
  await db.orm.public.Category.where(all()).deleteAll();
  await db.orm.public.User.where(all()).deleteAll();

  const adminId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  await db.orm.public.User.createAll([
    {
      id: adminId,
      email: "admin@example.com",
      name: "Admin",
      role: "ADMIN",
    },
    {
      id: userId,
      email: "user@example.com",
      name: "Example User",
      role: "USER",
    },
  ]);

  const categories = Array.from({ length: 5 }, (_, i) => ({
    id: crypto.randomUUID(),
    name: `Category ${i + 1}`,
  }));
  await db.orm.public.Category.createAll(categories);

  const posts = Array.from({ length: 15 }, (_, i) => ({
    id: crypto.randomUUID(),
    title: `Post ${String(i + 1).padStart(2, "0")}`,
    content: `Sample content for post ${i + 1}`,
    published: i % 3 !== 0,
    authorId: i % 2 === 0 ? userId : adminId,
  }));
  await db.orm.public.Post.createAll(posts);

  const postCategories = posts.map((post, i) => ({
    postId: post.id,
    categoryId: categories[i % categories.length]!.id,
  }));
  await db.orm.public.PostToCategory.createAll(postCategories);

  console.log("Seeded database successfully");
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
