import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "../prisma/contract.js";

const contractPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../prisma/contract.json",
);
const contractJson = JSON.parse(readFileSync(contractPath, "utf8"));

export const contract = contractFromJson<Contract>(contractJson);

export const getDatabaseUrl = () =>
  process.env.DATABASE_URL ||
  "postgresql://postgres:password@localhost:5432/postgres";

export const createPrismaClient = () => {
  return postgres({
    contract,
    url: getDatabaseUrl(),
  });
};

export type PrismaDb = ReturnType<typeof createPrismaClient>;
