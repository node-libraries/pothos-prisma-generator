import { createPrismaClient, type PrismaDb } from "./client.js";

export type Context = {
  user?: { name: string; id: string; roles: string[] };
};

export const db: PrismaDb = createPrismaClient();
