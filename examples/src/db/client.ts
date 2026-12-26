import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "../prisma/contract.js";
import contractJson from "../prisma/contract.json" with { type: "json" };

export const contract = contractFromJson<Contract>(contractJson);

export const getDatabaseUrl = (): string =>
  process.env.DATABASE_URL ??
  "postgresql://postgres:password@localhost:35432/postgres?schema=public";

export const db = postgres({
  contract,
  url: getDatabaseUrl(),
});

export type PrismaDb = typeof db;
