import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@prisma/orm-postgres/config";
import { createPostgresControlClient } from "@prisma/orm-postgres/control";

const schemaPath = fileURLToPath(
  new URL("../prisma/contract.prisma", import.meta.url),
);
const jsonPath = fileURLToPath(
  new URL("../src/prisma/contract.json", import.meta.url),
);
const dtsPath = fileURLToPath(
  new URL("../src/prisma/contract.d.ts", import.meta.url),
);

const { contract } = defineConfig({
  contract: schemaPath,
  output: jsonPath,
});

const result = await createPostgresControlClient().emit({
  contractConfig: {
    source: contract!.source,
    output: contract!.output!,
    typesModule: contract!.typesModule!,
  },
});

if (!result.ok) {
  console.error(JSON.stringify(result.failure, null, 2));
  process.exit(1);
}

const emitted = result.value;
await mkdir(path.dirname(jsonPath), { recursive: true });
await writeFile(jsonPath, emitted.contractJson, "utf8");
await writeFile(dtsPath, emitted.contractDts, "utf8");
console.log("Emitted src/prisma/contract.json and src/prisma/contract.d.ts");
