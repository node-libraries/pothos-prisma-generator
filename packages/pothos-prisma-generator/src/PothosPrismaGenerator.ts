import { BasePlugin, type BuildCache, type SchemaTypes } from "@pothos/core";
import { defineModelObject } from "./definers/model.js";
import {
  defineCreateMany,
  defineCreateOne,
  defineDelete,
  defineUpdate,
  defineUpsertOne,
} from "./definers/mutation.js";
import {
  defineCount,
  defineFindFirst,
  defineFindMany,
} from "./definers/query.js";
import { type ModelData, PrismaGenerator } from "./generator.js";

export class PothosPrismaGenerator<
  Types extends SchemaTypes,
  T extends object = object,
> extends BasePlugin<Types, T> {
  generator: PrismaGenerator<Types>;

  constructor(
    buildCache: BuildCache<Types>,
    name: keyof PothosSchemaTypes.Plugins<Types>,
  ) {
    super(buildCache, name);
    this.generator = new PrismaGenerator(this.builder);
  }

  beforeBuild(): void {
    const builder = this.builder;
    const generator = this.generator;
    const models = generator.getModels();

    const hasQueries = Object.values(models).some((m) =>
      m.operations.some(
        (op) => op === "findMany" || op === "findFirst" || op === "count",
      ),
    );
    const hasMutations = Object.values(models).some((m) =>
      m.operations.some(
        (op) =>
          op === "createOne" ||
          op === "createMany" ||
          op === "upsertOne" ||
          op === "update" ||
          op === "delete",
      ),
    );

    if (hasQueries && !builder.configStore.typeConfigs.has("Query")) {
      builder.queryType({});
    }
    if (hasMutations && !builder.configStore.typeConfigs.has("Mutation")) {
      builder.mutationType({});
    }

    for (const [modelName, modelData] of Object.entries(models)) {
      defineModelObject(builder, generator, modelName, modelData, models);
      this.defineOperations(modelName, modelData);
    }
  }

  private defineOperations(modelName: string, modelData: ModelData) {
    const { operations } = modelData;
    const builder = this.builder;
    const generator = this.generator;

    if (operations.includes("findMany")) {
      defineFindMany(builder, generator, modelName, modelData);
    }
    if (operations.includes("findFirst")) {
      defineFindFirst(builder, generator, modelName, modelData);
    }
    if (operations.includes("count")) {
      defineCount(builder, generator, modelName, modelData);
    }
    if (operations.includes("createOne")) {
      defineCreateOne(builder, generator, modelName, modelData);
    }
    if (operations.includes("createMany")) {
      defineCreateMany(builder, generator, modelName, modelData);
    }
    if (
      operations.includes("upsertOne") &&
      modelData.primaryFields.length > 0
    ) {
      defineUpsertOne(builder, generator, modelName, modelData);
    }
    if (operations.includes("update")) {
      defineUpdate(builder, generator, modelName, modelData);
    }
    if (operations.includes("delete")) {
      defineDelete(builder, generator, modelName, modelData);
    }
  }
}
