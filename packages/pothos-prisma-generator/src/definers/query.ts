import type { SchemaTypes } from "@pothos/core";
import { collectionFromInfo } from "@pothos/plugin-prisma-next";
import type {
  FieldNode,
  FragmentDefinitionNode,
  GraphQLResolveInfo,
  SelectionNode,
} from "graphql";
import type { ModelData, PrismaGenerator } from "../generator.js";
import { checkPermissionsAndGetParams } from "../libs/permissions.js";
import {
  applyQueryOptionsToCollection,
  codecToGraphQLScalar,
  createWhereCallback,
} from "../libs/prisma.js";
import {
  combineWhere,
  prepareQueryOptions,
  type QueryArgs,
  runWithHooks,
} from "../libs/resolver-helpers.js";

const NUMERIC_SCALARS = new Set(["Int", "BigInt", "Float", "Decimal"]);
const NON_MINMAX_SCALARS = new Set(["Boolean", "Json", "Bytes"]);

function collectSubFieldNames(
  selections: readonly SelectionNode[],
  fragments: Record<string, FragmentDefinitionNode>,
  visited = new Set<string>(),
): Map<string, FieldNode[]> {
  const result = new Map<string, FieldNode[]>();
  const addNode = (node: FieldNode) => {
    const name = node.name.value;
    if (name === "__typename") return;
    const list = result.get(name);
    if (list) {
      list.push(node);
    } else {
      result.set(name, [node]);
    }
  };

  for (const sel of selections) {
    if (sel.kind === "Field") {
      addNode(sel);
    } else if (sel.kind === "InlineFragment") {
      for (const [, nodes] of collectSubFieldNames(
        sel.selectionSet.selections,
        fragments,
        visited,
      )) {
        for (const n of nodes) addNode(n);
      }
    } else if (sel.kind === "FragmentSpread") {
      const fragName = sel.name.value;
      if (visited.has(fragName)) continue;
      const frag = fragments[fragName];
      if (!frag) continue;
      visited.add(fragName);
      for (const [, nodes] of collectSubFieldNames(
        frag.selectionSet.selections,
        fragments,
        visited,
      )) {
        for (const n of nodes) addNode(n);
      }
      visited.delete(fragName);
    }
  }
  return result;
}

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

  if (modelData.afterExecute) {
    builder.queryFields((t) => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [operationName]: (t as any).field({
        type: [tableSingularAlias],
        nullable: false,
        args: {
          offset: t.arg({ type: "Int" }),
          limit: t.arg({ type: "Int" }),
          where: t.arg({ type: inputWhere }),
          orderBy: t.arg({ type: [inputOrderBy] }),
        },
        resolve: async (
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
          return runWithHooks(
            modelData,
            {
              ctx,
              modelName,
              operation: "findMany",
              args: args as Record<string, unknown>,
            },
            async () => {
              const queryOptions = prepareQueryOptions(args, params, true);
              const collection = applyQueryOptionsToCollection(
                generator.getCollection(ctx, modelName),
                queryOptions,
                modelData.meta,
                generator.allContractModels,
              );
              const planned = await collectionFromInfo({
                collection,
                context: ctx,
                info,
              });
              return planned.all();
            },
          );
        },
      }),
    }));
    return;
  }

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
        if (modelData.beforeExecute) {
          await modelData.beforeExecute({
            ctx,
            modelName,
            operation: "findMany",
            args: args as Record<string, unknown>,
          });
        }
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

  if (modelData.afterExecute) {
    builder.queryFields((t) => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [operationName]: (t as any).field({
        type: tableSingularAlias,
        nullable: true,
        args: {
          offset: t.arg({ type: "Int" }),
          where: t.arg({ type: inputWhere }),
          orderBy: t.arg({ type: [inputOrderBy] }),
        },
        resolve: async (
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
          return runWithHooks(
            modelData,
            {
              ctx,
              modelName,
              operation: "findFirst",
              args: args as Record<string, unknown>,
            },
            async () => {
              const queryOptions = prepareQueryOptions(args, params, false);
              const collection = applyQueryOptionsToCollection(
                generator.getCollection(ctx, modelName),
                queryOptions,
                modelData.meta,
                generator.allContractModels,
              );
              const planned = await collectionFromInfo({
                collection,
                context: ctx,
                info,
              });
              return planned.first();
            },
          );
        },
      }),
    }));
    return;
  }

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
        if (modelData.beforeExecute) {
          await modelData.beforeExecute({
            ctx,
            modelName,
            operation: "findFirst",
            args: args as Record<string, unknown>,
          });
        }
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

export function defineFindUnique<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { tableSingularAlias, operationAliases } = modelData;
  const inputUnique = generator.getInputUnique(modelName);
  const operationName =
    operationAliases.findUnique ?? `findUnique${tableSingularAlias}`;

  if (modelData.afterExecute) {
    builder.queryFields((t) => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [operationName]: (t as any).field({
        type: tableSingularAlias,
        nullable: true,
        args: {
          where: t.arg({ type: inputUnique, required: true }),
        },
        resolve: async (
          _parent: unknown,
          args: { where: Record<string, unknown> },
          ctx: object,
          info: GraphQLResolveInfo,
        ) => {
          const params = await checkPermissionsAndGetParams(
            modelName,
            "findUnique",
            ctx,
            info,
            modelData,
          );
          return runWithHooks(
            modelData,
            { ctx, modelName, operation: "findUnique", args },
            async () => {
              const pkWhere = Object.fromEntries(
                Object.entries(args.where).map(([k, v]) => [k, { eq: v }]),
              );
              const combinedWhere = combineWhere(pkWhere, params.where);
              const collection = generator.getCollection(ctx, modelName);
              const whereCb = createWhereCallback(
                combinedWhere,
                modelData.meta,
                generator.allContractModels,
              );
              const planned = await collectionFromInfo({
                collection: whereCb ? collection.where(whereCb) : collection,
                context: ctx,
                info,
              });
              return planned.first();
            },
          );
        },
      }),
    }));
    return;
  }

  builder.queryFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).prismaField({
      type: modelName,
      nullable: true,
      args: {
        where: t.arg({ type: inputUnique, required: true }),
      },
      collection: async (
        _parent: unknown,
        args: { where: Record<string, unknown> },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "findUnique",
          ctx,
          info,
          modelData,
        );
        if (modelData.beforeExecute) {
          await modelData.beforeExecute({
            ctx,
            modelName,
            operation: "findUnique",
            args,
          });
        }
        const pkWhere = Object.fromEntries(
          Object.entries(args.where).map(([k, v]) => [k, { eq: v }]),
        );
        const combinedWhere = combineWhere(pkWhere, params.where);
        const collection = generator.getCollection(ctx, modelName);
        const whereCb = createWhereCallback(
          combinedWhere,
          modelData.meta,
          generator.allContractModels,
        );
        return whereCb ? collection.where(whereCb) : collection;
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
        return runWithHooks(
          modelData,
          {
            ctx,
            modelName,
            operation: "count",
            args: args as Record<string, unknown>,
          },
          async () => {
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
        );
      },
    } as never),
  }));
}

export function defineAggregate<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { fields, filterColumns, operationAliases, tableSingularAlias } =
    modelData;
  const inputWhere = generator.getInputWhere(modelName);
  const operationName =
    operationAliases.aggregate ?? `aggregate${tableSingularAlias}`;

  const allowedFields = fields.filter(
    (f) => filterColumns.includes(f.name) && !f.isList,
  );
  const minMaxFields = allowedFields.filter(
    (f) =>
      Boolean(f.enumName) ||
      !NON_MINMAX_SCALARS.has(codecToGraphQLScalar(f.codecId)),
  );
  const numericFields = allowedFields.filter(
    (f) =>
      !f.enumName && NUMERIC_SCALARS.has(codecToGraphQLScalar(f.codecId)),
  );

  const minMaxRef =
    minMaxFields.length > 0
      ? builder.objectRef<Record<string, unknown>>(
          `${tableSingularAlias}AggregateMinMax`,
        )
      : undefined;
  minMaxRef?.implement({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fields: (t: any) =>
      Object.fromEntries(
        minMaxFields.map((f) => [
          f.name,
          t.expose(f.name, {
            type: generator.getDataType(f),
            nullable: true,
          }),
        ]),
      ),
  });

  const sumRef =
    numericFields.length > 0
      ? builder.objectRef<Record<string, unknown>>(
          `${tableSingularAlias}AggregateSum`,
        )
      : undefined;
  sumRef?.implement({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fields: (t: any) =>
      Object.fromEntries(
        numericFields.map((f) => [
          f.name,
          t.expose(f.name, {
            type: generator.getDataType(f),
            nullable: true,
          }),
        ]),
      ),
  });

  const avgRef =
    numericFields.length > 0
      ? builder.objectRef<Record<string, unknown>>(
          `${tableSingularAlias}AggregateAvg`,
        )
      : undefined;
  avgRef?.implement({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fields: (t: any) =>
      Object.fromEntries(
        numericFields.map((f) => [
          f.name,
          t.exposeFloat(f.name, { nullable: true }),
        ]),
      ),
  });

  const aggregateRef = builder.objectRef<{
    count: number;
    min?: Record<string, unknown>;
    max?: Record<string, unknown>;
    sum?: Record<string, unknown>;
    avg?: Record<string, unknown>;
  }>(`${tableSingularAlias}Aggregate`);

  aggregateRef.implement({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fields: (t: any) => ({
      count: t.exposeInt("count", { nullable: false }),
      ...(minMaxRef
        ? {
            min: t.expose("min", { type: minMaxRef, nullable: true }),
            max: t.expose("max", { type: minMaxRef, nullable: true }),
          }
        : {}),
      ...(sumRef
        ? { sum: t.expose("sum", { type: sumRef, nullable: true }) }
        : {}),
      ...(avgRef
        ? { avg: t.expose("avg", { type: avgRef, nullable: true }) }
        : {}),
    }),
  });

  const minMaxSet = new Set(minMaxFields.map((f) => f.name));
  const numericSet = new Set(numericFields.map((f) => f.name));

  builder.queryFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: aggregateRef,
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
          "aggregate",
          ctx,
          info,
          modelData,
        );
        return runWithHooks(
          modelData,
          {
            ctx,
            modelName,
            operation: "aggregate",
            args: args as Record<string, unknown>,
          },
          async () => {
            const topSelections = collectSubFieldNames(
              info.fieldNodes.flatMap((n) => n.selectionSet?.selections ?? []),
              info.fragments,
            );

            const extractChildCols = (
              section: string,
              allowed: Set<string>,
            ): string[] => {
              const nodes = topSelections.get(section);
              if (!nodes) return [];
              const childMap = collectSubFieldNames(
                nodes.flatMap((n) => n.selectionSet?.selections ?? []),
                info.fragments,
              );
              return [...childMap.keys()].filter((col) => allowed.has(col));
            };

            const wantCount = topSelections.has("count");
            const minCols = extractChildCols("min", minMaxSet);
            const maxCols = extractChildCols("max", minMaxSet);
            const sumCols = extractChildCols("sum", numericSet);
            const avgCols = extractChildCols("avg", numericSet);

            if (
              !wantCount &&
              minCols.length === 0 &&
              maxCols.length === 0 &&
              sumCols.length === 0 &&
              avgCols.length === 0
            ) {
              return { count: 0 };
            }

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
            const raw = await collection.aggregate((agg: any) => {
              const spec: Record<string, unknown> = {};
              if (wantCount) spec.__count = agg.count();
              for (const col of minCols) spec[`__min_${col}`] = agg.min(col);
              for (const col of maxCols) spec[`__max_${col}`] = agg.max(col);
              for (const col of sumCols) spec[`__sum_${col}`] = agg.sum(col);
              for (const col of avgCols) spec[`__avg_${col}`] = agg.avg(col);
              return spec;
            });

            const res: {
              count: number;
              min?: Record<string, unknown>;
              max?: Record<string, unknown>;
              sum?: Record<string, unknown>;
              avg?: Record<string, unknown>;
            } = {
              count: wantCount ? Number(raw.__count ?? 0) : 0,
            };
            if (minCols.length > 0) {
              res.min = Object.fromEntries(
                minCols.map((col) => [col, raw[`__min_${col}`] ?? null]),
              );
            }
            if (maxCols.length > 0) {
              res.max = Object.fromEntries(
                maxCols.map((col) => [col, raw[`__max_${col}`] ?? null]),
              );
            }
            if (sumCols.length > 0) {
              res.sum = Object.fromEntries(
                sumCols.map((col) => [col, raw[`__sum_${col}`] ?? null]),
              );
            }
            if (avgCols.length > 0) {
              res.avg = Object.fromEntries(
                avgCols.map((col) => [
                  col,
                  raw[`__avg_${col}`] != null
                    ? Number(raw[`__avg_${col}`])
                    : null,
                ]),
              );
            }
            return res;
          },
        );
      },
    }),
  }));
}
