import type { SchemaTypes } from "@pothos/core";
import { collectionFromInfo } from "@pothos/plugin-prisma-next";
import { all, and, or } from "@prisma/orm-family-sql/orm-client";
import type { GraphQLResolveInfo } from "graphql";
import type { ModelData, PrismaGenerator } from "../generator.js";
import { checkPermissionsAndGetParams } from "../libs/permissions.js";
import {
  type ContractModelMeta,
  createWhereCallback,
  getModelCollection,
  runInTransaction,
} from "../libs/prisma.js";
import { combineWhere, separateInput } from "../libs/resolver-helpers.js";

function buildPkWhere(
  rows: Record<string, unknown>[],
  modelData: ModelData,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): ((accessor: any) => any) | undefined {
  const pkFields = modelData.primaryFields;
  if (rows.length === 0 || pkFields.length === 0) return undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (accessor: any) => {
    if (pkFields.length === 1) {
      const pk = pkFields[0]!.name;
      const values = rows.map((r) => r[pk]);
      return values.length === 1
        ? accessor[pk].eq(values[0])
        : accessor[pk].in(values);
    }
    const rowExprs = rows.map((r) =>
      and(...pkFields.map((pk) => accessor[pk.name].eq(r[pk.name]))),
    );
    return rowExprs.length === 1 ? rowExprs[0] : or(...rowExprs);
  };
}

async function applyToManyRelations({
  rows,
  relationInputs,
  modelData,
  ctx,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client,
  models,
  allContractModels,
}: {
  rows: Record<string, unknown>[];
  relationInputs: [string, unknown][][];
  modelData: ModelData;
  ctx: object;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  models: Record<string, ModelData>;
  allContractModels: Record<string, ContractModelMeta>;
}) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const relEntries = relationInputs[i];
    if (!row || !relEntries?.length) continue;

    for (const [relationName, rawValue] of relEntries) {
      const rel = modelData.relations[relationName];
      if (!rel?.isToMany || !rawValue || typeof rawValue !== "object") {
        continue;
      }
      const targetMeta = allContractModels[rel.targetModelKey];
      const targetModelData = models[rel.targetModelKey];
      if (!targetMeta) continue;
      const targetCollection = getModelCollection(client, targetMeta);

      const fkMap: Record<string, unknown> = {};
      rel.localFields.forEach((localField, idx) => {
        const targetField = rel.targetFields[idx];
        if (targetField) {
          fkMap[targetField] = row[localField];
        }
      });

      const payload = rawValue as {
        create?: Record<string, unknown>[];
        set?: Record<string, unknown>[];
      };

      if (payload.create && payload.create.length > 0) {
        const targetParams = targetModelData
          ? await checkPermissionsAndGetParams(
              rel.targetModelKey,
              "createMany",
              ctx,
              null,
              targetModelData,
            )
          : undefined;

        const rowsToInsert = payload.create.map((item) => ({
          ...item,
          ...(targetParams?.input ?? {}),
          ...fkMap,
        }));
        await targetCollection.createAll(rowsToInsert);
      }

      if (payload.set && payload.set.length > 0) {
        const targetParams = targetModelData
          ? await checkPermissionsAndGetParams(
              rel.targetModelKey,
              "update",
              ctx,
              null,
              targetModelData,
            )
          : undefined;

        const updatePayload = {
          ...(targetParams?.input ?? {}),
          ...fkMap,
        };

        for (const item of payload.set) {
          const entries = Object.entries(item);
          if (entries.length === 0) continue;
          const itemFilter = Object.fromEntries(
            entries.map(([k, v]) => [k, { eq: v }]),
          );
          const combinedWhere = combineWhere(itemFilter, targetParams?.where);
          const whereCb = createWhereCallback(
            combinedWhere,
            targetMeta,
            allContractModels,
          );
          if (whereCb) {
            await targetCollection.where(whereCb).updateAll(updatePayload);
          }
        }
      }
    }
  }
}

export function defineCreateOne<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { fields, relations, tableSingularAlias, operationAliases } = modelData;
  const inputCreate = generator.getInputCreate(modelName);
  const operationName =
    operationAliases.createOne ?? `createOne${tableSingularAlias}`;

  builder.mutationFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: tableSingularAlias,
      nullable: false,
      args: { input: t.arg({ type: inputCreate, required: true }) },
      resolve: async (
        _parent: unknown,
        args: { input: Record<string, unknown> },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "createOne",
          ctx,
          info,
          modelData,
        );
        const { dbColumnsInput, relationFieldsInput } = separateInput(
          args.input,
          fields,
          relations,
          params.input as Record<string, unknown> | undefined,
        );

        const client = generator.getClient(ctx);

        if (relationFieldsInput.length === 0) {
          const collection = getModelCollection(client, modelData.meta);
          const planned = await collectionFromInfo({
            collection,
            context: ctx,
            info,
          });
          return planned.create(dbColumnsInput);
        }

        return runInTransaction(client, async (tx) => {
          const collection = getModelCollection(tx, modelData.meta);
          const created = await collection.create(dbColumnsInput);
          await applyToManyRelations({
            rows: [created],
            relationInputs: [relationFieldsInput],
            modelData,
            ctx,
            client: tx,
            models: generator.getModels(),
            allContractModels: generator.allContractModels,
          });

          const pkWhere = buildPkWhere([created], modelData);
          if (!pkWhere) return created;
          const planned = await collectionFromInfo({
            collection: collection.where(pkWhere),
            context: ctx,
            info,
          });
          return planned.first();
        });
      },
    }),
  }));
}

export function defineCreateMany<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const {
    fields,
    relations,
    tableSingularAlias,
    tablePluralAlias,
    operationAliases,
  } = modelData;
  const inputCreate = generator.getInputCreate(modelName);
  const operationName =
    operationAliases.createMany ??
    (tablePluralAlias
      ? `createMany${tablePluralAlias}`
      : `createMany${tableSingularAlias}`);

  builder.mutationFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: [tableSingularAlias],
      nullable: false,
      args: { input: t.arg({ type: [inputCreate], required: true }) },
      resolve: async (
        _parent: unknown,
        args: { input: Record<string, unknown>[] },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "createMany",
          ctx,
          info,
          modelData,
        );
        if (!args.input.length) return [];

        const separated = args.input.map((item) =>
          separateInput(
            item,
            fields,
            relations,
            params.input as Record<string, unknown> | undefined,
          ),
        );
        const dbColumnsInputs = separated.map((s) => s.dbColumnsInput);
        const relationFieldsInputs = separated.map(
          (s) => s.relationFieldsInput,
        );
        const hasRelations = relationFieldsInputs.some((r) => r.length > 0);

        const client = generator.getClient(ctx);

        if (!hasRelations) {
          const collection = getModelCollection(client, modelData.meta);
          const planned = await collectionFromInfo({
            collection,
            context: ctx,
            info,
          });
          return planned.createAll(dbColumnsInputs);
        }

        return runInTransaction(client, async (tx) => {
          const collection = getModelCollection(tx, modelData.meta);
          const created = await collection.createAll(dbColumnsInputs);
          await applyToManyRelations({
            rows: created,
            relationInputs: relationFieldsInputs,
            modelData,
            ctx,
            client: tx,
            models: generator.getModels(),
            allContractModels: generator.allContractModels,
          });

          const pkWhere = buildPkWhere(created, modelData);
          if (!pkWhere) return created;
          const planned = await collectionFromInfo({
            collection: collection.where(pkWhere),
            context: ctx,
            info,
          });
          return planned.all();
        });
      },
    }),
  }));
}

export function defineUpsertOne<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const {
    fields,
    primaryFields,
    relations,
    tableSingularAlias,
    operationAliases,
  } = modelData;
  const inputCreate = generator.getInputCreate(modelName);
  const operationName =
    operationAliases.upsertOne ?? `upsertOne${tableSingularAlias}`;

  builder.mutationFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: tableSingularAlias,
      nullable: false,
      args: { input: t.arg({ type: inputCreate, required: true }) },
      resolve: async (
        _parent: unknown,
        args: { input: Record<string, unknown> },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "upsertOne",
          ctx,
          info,
          modelData,
        );
        const { dbColumnsInput, relationFieldsInput } = separateInput(
          args.input,
          fields,
          relations,
          params.input as Record<string, unknown> | undefined,
        );

        const pkNames = new Set(primaryFields.map((f) => f.name));
        const updateData: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(dbColumnsInput)) {
          if (!pkNames.has(key)) {
            updateData[key] = value;
          }
        }

        const client = generator.getClient(ctx);
        const upsertPayload = {
          create: dbColumnsInput,
          update:
            Object.keys(updateData).length > 0 ? updateData : dbColumnsInput,
        };

        const hasWhere =
          params.where !== undefined && Object.keys(params.where).length > 0;
        const needsTransaction = relationFieldsInput.length > 0 || hasWhere;

        if (!needsTransaction) {
          const collection = getModelCollection(client, modelData.meta);
          const planned = await collectionFromInfo({
            collection,
            context: ctx,
            info,
          });
          return planned.upsert(upsertPayload);
        }

        return runInTransaction(client, async (tx) => {
          const collection = getModelCollection(tx, modelData.meta);

          if (
            hasWhere &&
            primaryFields.length > 0 &&
            primaryFields.every((pk) => dbColumnsInput[pk.name] !== undefined)
          ) {
            const pkFilter = Object.fromEntries(
              primaryFields.map((pk) => [
                pk.name,
                { eq: dbColumnsInput[pk.name] },
              ]),
            );
            const pkOnlyCb = createWhereCallback(
              pkFilter,
              modelData.meta,
              generator.allContractModels,
            );
            const existing = pkOnlyCb
              ? await collection.where(pkOnlyCb).first()
              : null;
            if (existing) {
              const allowedWhere = combineWhere(pkFilter, params.where);
              const allowedCb = createWhereCallback(
                allowedWhere,
                modelData.meta,
                generator.allContractModels,
              );
              const allowed = allowedCb
                ? await collection.where(allowedCb).first()
                : null;
              if (!allowed) {
                throw new Error("No permission");
              }
            }
          }

          if (relationFieldsInput.length === 0) {
            const planned = await collectionFromInfo({
              collection,
              context: ctx,
              info,
            });
            return planned.upsert(upsertPayload);
          }

          const result = await collection.upsert(upsertPayload);
          await applyToManyRelations({
            rows: [result],
            relationInputs: [relationFieldsInput],
            modelData,
            ctx,
            client: tx,
            models: generator.getModels(),
            allContractModels: generator.allContractModels,
          });

          const pkWhere = buildPkWhere([result], modelData);
          if (!pkWhere) return result;
          const planned = await collectionFromInfo({
            collection: collection.where(pkWhere),
            context: ctx,
            info,
          });
          return planned.first();
        });
      },
    }),
  }));
}

export function defineUpdate<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { fields, relations, tableSingularAlias, operationAliases } = modelData;
  const inputUpdate = generator.getInputUpdate(modelName);
  const inputWhere = generator.getInputWhere(modelName);
  const operationName =
    operationAliases.update ?? `update${tableSingularAlias}`;

  builder.mutationFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: [tableSingularAlias],
      nullable: false,
      args: {
        input: t.arg({ type: inputUpdate, required: true }),
        where: t.arg({ type: inputWhere }),
      },
      resolve: async (
        _parent: unknown,
        args: { input: Record<string, unknown>; where?: object },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "update",
          ctx,
          info,
          modelData,
        );
        const { dbColumnsInput, relationFieldsInput } = separateInput(
          args.input,
          fields,
          relations,
          params.input as Record<string, unknown> | undefined,
        );
        const hasDbColumns = Object.keys(dbColumnsInput).length > 0;
        const hasRelations = relationFieldsInput.length > 0;

        if (!hasDbColumns && !hasRelations) return [];

        const where = combineWhere(args.where, params.where);
        const whereCb = createWhereCallback(
          where,
          modelData.meta,
          generator.allContractModels,
        );

        const client = generator.getClient(ctx);

        if (hasDbColumns && !hasRelations) {
          const baseCollection = getModelCollection(client, modelData.meta);
          const filteredCollection = whereCb
            ? baseCollection.where(whereCb)
            : baseCollection.where(all());
          const planned = await collectionFromInfo({
            collection: filteredCollection,
            context: ctx,
            info,
          });
          return planned.updateAll(dbColumnsInput);
        }

        return runInTransaction(client, async (tx) => {
          const baseCollection = getModelCollection(tx, modelData.meta);
          const filteredCollection = whereCb
            ? baseCollection.where(whereCb)
            : baseCollection.where(all());

          const rows = hasDbColumns
            ? await filteredCollection.updateAll(dbColumnsInput)
            : await filteredCollection.all();
          if (rows.length === 0) return [];

          await applyToManyRelations({
            rows,
            relationInputs: Array(rows.length).fill(relationFieldsInput),
            modelData,
            ctx,
            client: tx,
            models: generator.getModels(),
            allContractModels: generator.allContractModels,
          });

          const pkWhere = buildPkWhere(rows, modelData);
          if (!pkWhere) return rows;
          const planned = await collectionFromInfo({
            collection: baseCollection.where(pkWhere),
            context: ctx,
            info,
          });
          return planned.all();
        });
      },
    }),
  }));
}

export function defineDelete<Types extends SchemaTypes>(
  builder: PothosSchemaTypes.SchemaBuilder<Types>,
  generator: PrismaGenerator<Types>,
  modelName: string,
  modelData: ModelData,
) {
  const { tableSingularAlias, operationAliases } = modelData;
  const inputWhere = generator.getInputWhere(modelName);
  const operationName =
    operationAliases.delete ?? `delete${tableSingularAlias}`;

  builder.mutationFields((t) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [operationName]: (t as any).field({
      type: [tableSingularAlias],
      nullable: false,
      args: { where: t.arg({ type: inputWhere }) },
      resolve: async (
        _parent: unknown,
        args: { where?: object },
        ctx: object,
        info: GraphQLResolveInfo,
      ) => {
        const params = await checkPermissionsAndGetParams(
          modelName,
          "delete",
          ctx,
          info,
          modelData,
        );
        const where = combineWhere(args.where, params.where);
        const whereCb = createWhereCallback(
          where,
          modelData.meta,
          generator.allContractModels,
        );

        const client = generator.getClient(ctx);

        return runInTransaction(client, async (tx) => {
          const baseCollection = getModelCollection(tx, modelData.meta);
          const filteredCollection = whereCb
            ? baseCollection.where(whereCb)
            : baseCollection.where(all());

          const planned = await collectionFromInfo({
            collection: filteredCollection,
            context: ctx,
            info,
          });
          const rows = await planned.all();
          if (rows.length === 0) return [];

          const pkWhere = buildPkWhere(rows, modelData);
          if (pkWhere) {
            await baseCollection.where(pkWhere).deleteAll();
          } else {
            await filteredCollection.deleteAll();
          }

          return rows;
        });
      },
    }),
  }));
}
