import type { SchemaTypes } from "@pothos/core";
import { collectionFromInfo } from "@pothos/plugin-prisma-next";
import type { GraphQLResolveInfo } from "graphql";
import type { ModelData, PrismaGenerator } from "../generator.js";
import { checkPermissionsAndGetParams } from "../libs/permissions.js";
import { type ContractRelation, createWhereCallback } from "../libs/prisma.js";
import { combineWhere, normalizeOrderBy } from "../libs/resolver-helpers.js";

export function defineModelObject<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
  models: Record<string, ModelData>,
) {
  const {
    relations,
    fields,
    filterColumns,
    tableSingularAlias,
    customFields,
    fieldReadable,
  } = modelData;

  const filterRelations = Object.entries(relations).filter(
    ([, rel]) => models[rel.targetModelKey],
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (builder as any).prismaObject(modelName, {
    name: tableSingularAlias,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fields: (t: any) => {
      const columnList = fields
        .filter(({ name }) => filterColumns.includes(name))
        .map((f) => {
          if (!fieldReadable) {
            return [
              f.name,
              t.expose(f.name, {
                type: generator.getDataType(f),
                nullable: f.nullable,
              }),
            ];
          }
          return [
            f.name,
            t.field({
              type: generator.getDataType(f),
              nullable: true,
              select: [f.name],
              resolve: async (
                parent: Record<string, unknown>,
                _args: Record<string, unknown>,
                ctx: object,
              ) => {
                const readable = await fieldReadable({
                  ctx,
                  modelName,
                  fieldName: f.name,
                  parent,
                });
                if (readable === false) return null;
                return parent[f.name] ?? null;
              },
            }),
          ];
        });

      const relayList = filterRelations
        .filter(([name]) => filterColumns.includes(name))
        .flatMap(([relayName, rel]) => {
          const entry = createRelationField(
            t,
            generator,
            relayName,
            rel,
            models,
          );
          return entry ? [entry] : [];
        });

      const relayCountList = filterRelations
        .filter(
          ([name, rel]) => rel.isToMany && filterColumns.includes(`${name}Count`),
        )
        .flatMap(([relayName, rel]) => {
          const entry = createRelationCountField(
            t,
            generator,
            relayName,
            rel,
            models,
          );
          return entry ? [entry] : [];
        });

      const extraFields = customFields ? Object.entries(customFields(t)) : [];

      return Object.fromEntries([
        ...columnList,
        ...relayList,
        ...relayCountList,
        ...extraFields,
      ]);
    },
  });
}

function createRelationField<Types extends SchemaTypes>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any,
  generator: PrismaGenerator<Types>,
  relayName: string,
  rel: ContractRelation,
  models: Record<string, ModelData>,
) {
  const targetModelName = rel.targetModelKey;
  const targetModelData = models[targetModelName]!;
  const operation = rel.isToMany ? "findMany" : "findFirst";

  if (!targetModelData.operations.includes(operation)) return undefined;

  if (!rel.isToMany) {
    if (!targetModelData.executable && !targetModelData.where) {
      return [
        relayName,
        t.relation(relayName, {
          nullable: rel.nullable,
        }),
      ] as const;
    }

    return [
      relayName,
      t.field({
        type: targetModelData.tableSingularAlias,
        nullable: rel.nullable || Boolean(targetModelData.where),
        select: rel.localFields,
        resolve: async (
          parent: Record<string, unknown>,
          _args: Record<string, unknown>,
          ctx: object,
          info: GraphQLResolveInfo,
        ) => {
          const params = await checkPermissionsAndGetParams(
            targetModelName,
            operation,
            ctx,
            null,
            targetModelData,
          );

          const fkFilter: Record<string, unknown> = {};
          for (let i = 0; i < rel.localFields.length; i++) {
            const localField = rel.localFields[i]!;
            const targetField = rel.targetFields[i];
            const val = parent[localField];
            if (val == null || !targetField) {
              return null;
            }
            fkFilter[targetField] = { eq: val };
          }

          const combinedWhere = combineWhere(fkFilter, params.where);
          const whereCb = createWhereCallback(
            combinedWhere,
            targetModelData.meta,
            generator.allContractModels,
          );
          const targetCollection = generator.getCollection(
            ctx,
            targetModelName,
          );
          const planned = await collectionFromInfo({
            collection: whereCb
              ? targetCollection.where(whereCb)
              : targetCollection,
            context: ctx,
            info,
          });
          return planned.first();
        },
      }),
    ] as const;
  }

  const inputWhere = generator.getInputWhere(targetModelName);
  const inputOrderBy = generator.getInputOrderBy(targetModelName);

  return [
    relayName,
    t.relation(relayName, {
      nullable: false,
      args: {
        offset: t.arg({ type: "Int" }),
        limit: t.arg({ type: "Int" }),
        where: t.arg({ type: inputWhere }),
        orderBy: t.arg({ type: [inputOrderBy] }),
      },
      query: async (
        args: {
          where?: object;
          offset?: number;
          limit?: number;
          orderBy?: (Record<string, unknown> | null | undefined)[];
        },
        ctx: object,
      ) => {
        const params = await checkPermissionsAndGetParams(
          targetModelName,
          operation,
          ctx,
          null,
          targetModelData,
        );

        const combinedWhere = combineWhere(args.where, params.where);
        const whereCb = createWhereCallback(
          combinedWhere,
          targetModelData.meta,
          generator.allContractModels,
        );

        const requestedLimit =
          args.limit != null ? Math.max(0, args.limit) : undefined;
        const limit =
          params.limit != null && requestedLimit != null
            ? Math.min(params.limit, requestedLimit)
            : (params.limit ?? requestedLimit);
        const offset =
          args.offset != null ? Math.max(0, args.offset) : undefined;

        const orderBy = normalizeOrderBy(args.orderBy) ?? params.orderBy;

        const queryLiteral: Record<string, unknown> = {};
        if (whereCb) queryLiteral.where = whereCb;
        if (orderBy && Object.keys(orderBy).length > 0) {
          queryLiteral.orderBy = orderBy;
        }
        if (limit !== undefined) queryLiteral.limit = limit;
        if (offset !== undefined) queryLiteral.offset = offset;

        return queryLiteral;
      },
    }),
  ] as const;
}

function createRelationCountField<Types extends SchemaTypes>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any,
  generator: PrismaGenerator<Types>,
  relayName: string,
  rel: ContractRelation,
  models: Record<string, ModelData>,
) {
  const targetModelName = rel.targetModelKey;
  const targetModelData = models[targetModelName]!;
  const operation = "count";

  if (!targetModelData.operations.includes(operation)) return undefined;

  const inputWhere = generator.getInputWhere(targetModelName);

  return [
    `${relayName}Count`,
    t.relationCount(relayName, {
      args: {
        where: t.arg({ type: inputWhere }),
      },
      query: async (args: { where?: object }, ctx: object) => {
        const params = await checkPermissionsAndGetParams(
          targetModelName,
          operation,
          ctx,
          null,
          targetModelData,
        );
        const combinedWhere = combineWhere(args.where, params.where);
        const whereCb = createWhereCallback(
          combinedWhere,
          targetModelData.meta,
          generator.allContractModels,
        );
        return whereCb ? { where: whereCb } : {};
      },
    }),
  ] as const;
}
