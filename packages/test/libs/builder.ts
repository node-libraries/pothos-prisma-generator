import SchemaBuilder from "@pothos/core";
import PrismaNextPlugin from "@pothos/plugin-prisma-next";
import PothosPrismaGeneratorPlugin from "pothos-prisma-generator";
import type { Contract } from "../prisma/contract.js";
import { type Context, db } from "./context.js";

export type GeneratorOptions = PothosSchemaTypes.SchemaBuilderOptions<
  PothosSchemaTypes.ExtendDefaultTypes<{
    PrismaContract: Contract;
    Context: Context;
  }>
>["pothosPrismaGenerator"];

export const createBuilder = (
  pothosPrismaGenerator: GeneratorOptions = {},
) => {
  return new SchemaBuilder<{
    PrismaContract: Contract;
    Context: Context;
  }>({
    plugins: [PrismaNextPlugin, PothosPrismaGeneratorPlugin],
    prisma: {
      client: db,
    },
    pothosPrismaGenerator,
  });
};
