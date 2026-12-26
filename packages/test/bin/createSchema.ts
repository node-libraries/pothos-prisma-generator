import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { printSchema } from "graphql";
import { createBuilder } from "../libs/builder.js";

const builder = createBuilder();
const schema = builder.toSchema();
const outPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../generated/schema.graphql",
);
writeFileSync(outPath, printSchema(schema), "utf8");
console.log("Generated schema.graphql");
