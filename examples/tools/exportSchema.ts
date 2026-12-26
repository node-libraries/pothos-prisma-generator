import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { printSchema } from "graphql";
import { schema } from "../src/builder.js";

const outputPath = path.resolve("./document/schema.graphql");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, printSchema(schema), "utf8");
console.log(`Exported schema to ${outputPath}`);
