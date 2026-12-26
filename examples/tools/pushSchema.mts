import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPostgresControlClient } from "@prisma/orm-postgres/control";
import { Client } from "pg";
import { contract, getDatabaseUrl } from "../src/db/client.js";

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../prisma/migrations",
);
const connectionString = getDatabaseUrl();
const pgClient = new Client({ connectionString });
await pgClient.connect();
try {
  await pgClient.query(`
    DROP SCHEMA IF EXISTS "public" CASCADE;
    CREATE SCHEMA "public";
    DROP SCHEMA IF EXISTS "prisma_contract" CASCADE;
  `);
} finally {
  await pgClient.end();
}

const control = createPostgresControlClient({ connection: connectionString });
try {
  const result = await control.dbUpdate({
    contract,
    mode: "apply",
    migrationsDir,
    acceptDataLoss: true,
    answerQuestions: async () => [],
    invocation: {
      cwd: process.cwd(),
      configPath: undefined,
      dbGiven: true,
    },
  });
  if (!result.ok) {
    console.error(JSON.stringify(result.failure, null, 2));
    process.exit(1);
  }
  console.log("Pushed schema and signed contract in PostgreSQL");
} finally {
  await control.close();
}
