import { graphql, type GraphQLSchema } from "graphql";
import { createBuilder, type GeneratorOptions } from "./builder.js";
import type { Context } from "./context.js";

export const createTestExecutor = (options: GeneratorOptions = {}) => {
  const builder = createBuilder(options);
  const schema: GraphQLSchema = builder.toSchema();

  const executeQuery = async <T = Record<string, unknown>>(
    source: string,
    variableValues?: Record<string, unknown>,
    contextValue: Context = {},
  ) => {
    const result = await graphql({
      schema,
      source,
      variableValues,
      contextValue,
    });
    return {
      data: result.data as T | null | undefined,
      errors: result.errors,
    };
  };

  return { schema, executeQuery };
};
