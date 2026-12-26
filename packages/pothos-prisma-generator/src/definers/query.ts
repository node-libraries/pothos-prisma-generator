import type { SchemaTypes } from "@pothos/core";
import type { GraphQLResolveInfo } from "graphql";
import type { ModelData, PrismaGenerator } from "../generator.js";
import { checkPermissionsAndGetParams } from "../libs/permissions.js";
import {
  applyQueryOptionsToCollection,
  createWhereCallback,
} from "../libs/prisma.js";
import {
  combineWhere,
  prepareQueryOptions,
  type QueryArgs,
} from "../libs/resolver-helpers.js";

export function defineFindMany<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { tableSingularAlias, tablePluralAlias, operationAliases } = modelData;
  const inputWhere = generator.getInputWhere(modelName);
  const inputOrderBy = generator.getInputOrderBy(modelName);
  const operationName =
    operationAliases.findMany ??
    (tablePluralAlias
      ? `findMany${tablePluralAlias}`
      : `findMany${tableSingularAlias}`);

  builder.queryFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).prismaField({
      type: [modelName],
      nullable: false,
      args: {
        offset: t.arg({ type: "Int" }),
        limit: t.arg({ type: "Int" }),
        where: t.arg({ type: inputWhere }),
        orderBy: t.arg({ type: [inputOrderBy] }),
      },
      collection: async (
        _parent: unknown,
        args: QueryArgs,
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "findMany",
          ctx,
          info,
          modelData,
        );
        const queryOptions = prepareQueryOptions(args, params, true);
        const collection = generator.getCollection(ctx, modelName);
        return applyQueryOptionsToCollection(
          collection,
          queryOptions,
          modelData.meta,
          generator.allContractModels,
        );
      },
    }),
  }));
}

export function defineFindFirst<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { tableSingularAlias, operationAliases } = modelData;
  const inputWhere = generator.getInputWhere(modelName);
  const inputOrderBy = generator.getInputOrderBy(modelName);
  const operationName =
    operationAliases.findFirst ?? `findFirst${tableSingularAlias}`;

  builder.queryFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).prismaField({
      type: modelName,
      nullable: true,
      args: {
        offset: t.arg({ type: "Int" }),
        where: t.arg({ type: inputWhere }),
        orderBy: t.arg({ type: [inputOrderBy] }),
      },
      collection: async (
        _parent: unknown,
        args: QueryArgs,
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "findFirst",
          ctx,
          info,
          modelData,
        );
        const queryOptions = prepareQueryOptions(args, params, false);
        const collection = generator.getCollection(ctx, modelName);
        return applyQueryOptionsToCollection(
          collection,
          queryOptions,
          modelData.meta,
          generator.allContractModels,
        );
      },
    }),
  }));
}

export function defineCount<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { operationAliases, tableSingularAlias } = modelData;
  const inputWhere = generator.getInputWhere(modelName);
  const operationName = operationAliases.count ?? `count${tableSingularAlias}`;

  builder.queryFields((t) => ({
    [operationName]: t.field({
      type: "Int",
      nullable: false,
      args: {
        where: t.arg({ type: inputWhere }),
      },
      resolve: async (
        _parent: unknown,
        args: { where?: object },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "count",
          ctx,
          info,
          modelData,
        );
        const where = combineWhere(args.where, params.where);
        let collection = generator.getCollection(ctx, modelName);
        const whereCb = createWhereCallback(
          where,
          modelData.meta,
          generator.allContractModels,
        );
        if (whereCb) {
          collection = collection.where(whereCb);
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await collection.aggregate((agg: any) => ({
          count: agg.count(),
        }));
        return Number(result.count ?? 0);
      },
    } as never),
  }));
}
