import { Client } from "pg";
import { getDatabaseUrl } from "../libs/client.js";

const client = new Client({ connectionString: getDatabaseUrl() });
await client.connect();

try {
  await client.query(`
    DROP TABLE IF EXISTS "public"."PostCategory" CASCADE;
    DROP TABLE IF EXISTS "public"."Post" CASCADE;
    DROP TABLE IF EXISTS "public"."Category" CASCADE;
    DROP TABLE IF EXISTS "public"."User" CASCADE;
    DROP TABLE IF EXISTS "public"."TypeTest" CASCADE;

    CREATE TABLE "public"."User" (
      "id" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT 'User',
      "role" TEXT NOT NULL DEFAULT 'USER' CHECK ("role" IN ('ADMIN', 'USER')),
      "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      PRIMARY KEY ("id"),
      UNIQUE ("email")
    );

    CREATE TABLE "public"."Category" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      PRIMARY KEY ("id")
    );

    CREATE TABLE "public"."Post" (
      "id" TEXT NOT NULL,
      "published" BOOLEAN NOT NULL DEFAULT false,
      "title" TEXT NOT NULL DEFAULT 'New Post',
      "content" TEXT NOT NULL DEFAULT '',
      "authorId" TEXT,
      "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
      PRIMARY KEY ("id"),
      FOREIGN KEY ("authorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE
    );
    CREATE INDEX "Post_authorId_idx" ON "public"."Post" ("authorId");

    CREATE TABLE "public"."PostCategory" (
      "postId" TEXT NOT NULL,
      "categoryId" TEXT NOT NULL,
      PRIMARY KEY ("postId", "categoryId"),
      FOREIGN KEY ("postId") REFERENCES "public"."Post"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("categoryId") REFERENCES "public"."Category"("id") ON DELETE CASCADE ON UPDATE CASCADE
    );
    CREATE INDEX "PostCategory_postId_idx" ON "public"."PostCategory" ("postId");
    CREATE INDEX "PostCategory_categoryId_idx" ON "public"."PostCategory" ("categoryId");

    CREATE TABLE "public"."TypeTest" (
      "id" TEXT NOT NULL,
      "scalarList" TEXT[] NOT NULL CHECK (array_position("scalarList", NULL) IS NULL),
      "role" TEXT NOT NULL CHECK ("role" IN ('ADMIN', 'USER')),
      PRIMARY KEY ("id")
    );
  `);
  console.log("Pushed schema to PostgreSQL");
} finally {
  await client.end();
}
