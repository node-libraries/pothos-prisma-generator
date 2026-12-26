import { BasePlugin, type BuildCache, type SchemaTypes } from "@pothos/core";
import { defineModelObject } from "./definers/model.js";
import {
  defineCreateMany,
  defineCreateOne,
  defineDelete,
  defineDeleteOne,
  defineUpdate,
  defineUpdateOne,
  defineUpsertOne,
} from "./definers/mutation.js";
import {
  defineAggregate,
  defineCount,
  defineFindFirst,
  defineFindMany,
  defineFindUnique,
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
        (op) =>
          op === "findMany" ||
          op === "findFirst" ||
          op === "findUnique" ||
          op === "count" ||
          op === "aggregate",
      ),
    );
    const hasMutations = Object.values(models).some((m) =>
      m.operations.some(
        (op) =>
          op === "createOne" ||
          op === "createMany" ||
          op === "upsertOne" ||
          op === "update" ||
          op === "updateOne" ||
          op === "delete" ||
          op === "deleteOne",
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
    const hasPk = modelData.primaryFields.length > 0;

    if (operations.includes("findMany")) {
      defineFindMany(builder, generator, modelName, modelData);
    }
    if (operations.includes("findFirst")) {
      defineFindFirst(builder, generator, modelName, modelData);
    }
    if (operations.includes("findUnique") && hasPk) {
      defineFindUnique(builder, generator, modelName, modelData);
    }
    if (operations.includes("count")) {
      defineCount(builder, generator, modelName, modelData);
    }
    if (operations.includes("aggregate")) {
      defineAggregate(builder, generator, modelName, modelData);
    }
    if (operations.includes("createOne")) {
      defineCreateOne(builder, generator, modelName, modelData);
    }
    if (operations.includes("createMany")) {
      defineCreateMany(builder, generator, modelName, modelData);
    }
    if (operations.includes("upsertOne") && hasPk) {
      defineUpsertOne(builder, generator, modelName, modelData);
    }
    if (operations.includes("update")) {
      defineUpdate(builder, generator, modelName, modelData);
    }
    if (operations.includes("updateOne") && hasPk) {
      defineUpdateOne(builder, generator, modelName, modelData);
    }
    if (operations.includes("delete")) {
      defineDelete(builder, generator, modelName, modelData);
    }
    if (operations.includes("deleteOne") && hasPk) {
      defineDeleteOne(builder, generator, modelName, modelData);
    }
  }
}
