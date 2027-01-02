import type { FieldRef, SchemaTypes } from "@pothos/core";
import {
  BigIntResolver,
  ByteResolver,
  DateResolver,
  DateTimeResolver,
  JSONResolver,
} from "graphql-scalars";
import { GraphQLError, GraphQLScalarType, Kind } from "graphql";
import { expandOperations, OperationBasic } from "./libs/operations.js";
import { createInputOperator } from "./libs/pothos.js";
import {
  codecToGraphQLScalar,
  type ContractEnum,
  type ContractField,
  type ContractModelMeta,
  type ContractRelation,
  extractContractMeta,
  getContractEnumKey,
  getModelCollection,
} from "./libs/prisma.js";

const DECIMAL_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function parseDecimalValue(value: unknown): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new GraphQLError(`Invalid Decimal value: ${value}`);
    }
    return String(value);
  }
  if (typeof value === "bigint") {
    return String(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!DECIMAL_PATTERN.test(trimmed)) {
      throw new GraphQLError(`Invalid Decimal value: ${value}`);
    }
    return trimmed;
  }
  throw new GraphQLError(`Invalid Decimal value: ${String(value)}`);
}

const DecimalScalar = new GraphQLScalarType({
  name: "Decimal",
  description: "Arbitrary-precision decimal scalar",
  serialize(value: unknown) {
    return value != null ? String(value) : null;
  },
  parseValue(value: unknown) {
    return value != null ? parseDecimalValue(value) : null;
  },
  parseLiteral(ast) {
    if (
      ast.kind === Kind.STRING ||
      ast.kind === Kind.INT ||
      ast.kind === Kind.FLOAT
    ) {
      return parseDecimalValue(ast.value);
    }
    throw new GraphQLError(`Invalid Decimal literal kind: ${ast.kind}`);
  },
});

const AUTO_SCALARS: Record<string, GraphQLScalarType> = {
  BigInt: BigIntResolver,
  Date: DateResolver,
  Bytes: ByteResolver,
  DateTime: DateTimeResolver,
  Json: JSONResolver,
  Decimal: DecimalScalar,
};

export type ModelData = {
  meta: ContractModelMeta;
  operations: (typeof OperationBasic)[number][];
  tableSingularAlias: string;
  tablePluralAlias?: string;
  operationAliases: { [key in (typeof OperationBasic)[number]]?: string };
  filterColumns: string[];
  filterInputColumns: string[];
  updateInputColumns: string[];
  fields: ContractField[];
  primaryFields: ContractField[];
  inputFields: ContractField[];
  updateInputFields: ContractField[];
  relations: Record<string, ContractRelation>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  customFields?: (t: any) => Record<string, FieldRef<any>>;
  executable?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => boolean | undefined | Promise<boolean | undefined>;
  limit?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => number | undefined | Promise<number | undefined>;
  orderBy?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => object | undefined | Promise<object | undefined>;
  where?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => object | undefined | Promise<object | undefined>;
  inputData?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => object | undefined | Promise<object | undefined>;
  depthLimit?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
  }) => number | undefined | Promise<number | undefined>;
  allowUnfilteredMutation: boolean;
  fieldReadable?: (params: {
    ctx: object;
    modelName: string;
    fieldName: string;
    parent: Record<string, unknown>;
  }) => boolean | undefined | Promise<boolean | undefined>;
  beforeExecute?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
    args: Record<string, unknown>;
  }) => void | Promise<void>;
  afterExecute?: (params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
    args: Record<string, unknown>;
    result: unknown;
  }) => unknown | Promise<unknown>;
};

export class PrismaGenerator<Types extends SchemaTypes> {
  enums: Record<string, PothosSchemaTypes.EnumRef<Types, unknown>> = {};
  inputOperators: Record<
    string,
    PothosSchemaTypes.InputObjectRef<Types, unknown>
  > = {};
  inputType: Record<
    string,
    Record<string, PothosSchemaTypes.InputObjectRef<Types, unknown>>
  > = {};
  usedInputTypeNames = new Set<string>();
  usedInputOperatorNames = new Set<string>();
  models?: Record<string, ModelData>;
  allContractModels: Record<string, ContractModelMeta> = {};
  contractEnums: Record<string, ContractEnum> = {};

  builder: PothosSchemaTypes.SchemaBuilder<Types>;

  constructor(builder: PothosSchemaTypes.SchemaBuilder<Types>) {
    this.builder = builder;
    this.createInputType();
  }

  getContract(): unknown {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prismaOpt = (this.builder.options as any).prisma;
    if (!prismaOpt) {
      throw new Error(
        "pothosPrismaGenerator requires @pothos/plugin-prisma-next options under `prisma`.",
      );
    }
    const contract =
      prismaOpt.context?.contract ?? prismaOpt.client?.context?.contract;
    if (!contract) {
      throw new Error(
        "Could not resolve Prisma contract from builder.options.prisma.",
      );
    }
    return contract;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getClient(ctx: object): any {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prismaOpt = (this.builder.options as any).prisma;
    return typeof prismaOpt.client === "function"
      ? prismaOpt.client(ctx)
      : prismaOpt.client;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getCollection(ctx: object, modelName: string): any {
    const modelData = this.getModels()[modelName];
    if (!modelData) {
      throw new Error(`Unknown model: ${modelName}`);
    }
    return getModelCollection(this.getClient(ctx), modelData.meta);
  }

  createModelInfo(): Record<string, ModelData> {
    const options = this.builder.options.pothosPrismaGenerator;
    const { models: contractModels, enums } = extractContractMeta(
      this.getContract(),
    );
    this.allContractModels = contractModels;
    this.contractEnums = enums;

    // Pre-register all contract enums
    for (const enumDef of Object.values(enums)) {
      if (!this.enums[enumDef.graphqlName]) {
        this.enums[enumDef.graphqlName] = this.builder.enumType(
          enumDef.graphqlName,
          {
            values: enumDef.values,
          },
        );
      }
    }

    const entries = Object.entries(contractModels).map(([modelKey, meta]) => {
      const allOptions = options?.all;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const modelOptions = (options?.models as any)?.[modelKey];

      const operationValue = (
        modelOptions?.operations ?? allOptions?.operations
      )?.({
        modelName: modelKey,
      });
      const operationIncludes = expandOperations(
        operationValue?.include ?? OperationBasic,
      );
      const operationExcludes = expandOperations(operationValue?.exclude ?? []);
      const operations = operationIncludes.filter(
        (v) => !operationExcludes.includes(v),
      );

      const aliasesValue = (modelOptions?.aliases ?? allOptions?.aliases)?.({
        modelName: modelKey,
      });
      const operationAliasValue = aliasesValue?.operations ?? {};
      const tableSingularAlias = aliasesValue?.singular ?? meta.graphqlName;
      const tablePluralAlias = aliasesValue?.plural;

      const fieldValue = (modelOptions?.fields ?? allOptions?.fields)?.({
        modelName: modelKey,
      });
      const toManyRelNames = Object.values(meta.relations)
        .filter((r) => r.isToMany)
        .map((r) => `${r.name}Count`);
      const includeFields = (fieldValue?.include as undefined | string[]) ?? [
        ...meta.fields.map((f) => f.name),
        ...Object.keys(meta.relations),
        ...toManyRelNames,
      ];
      const excludeFields = (fieldValue?.exclude as undefined | string[]) ?? [];
      const filterColumns = includeFields.filter(
        (name) => !excludeFields.includes(name),
      );

      const inputFieldFn = modelOptions?.inputFields ?? allOptions?.inputFields;
      const createInputFieldValue = inputFieldFn?.({
        modelName: modelKey,
        operation: "create",
      });
      const includeCreateInput = (createInputFieldValue?.include as
        | undefined
        | string[]) ?? [
        ...meta.fields.map((f) => f.name),
        ...Object.keys(meta.relations),
      ];
      const excludeCreateInput =
        (createInputFieldValue?.exclude as undefined | string[]) ?? [];
      const filterInputColumns = includeCreateInput.filter(
        (name) => !excludeCreateInput.includes(name),
      );

      const updateInputFieldValue = inputFieldFn?.({
        modelName: modelKey,
        operation: "update",
      });
      const includeUpdateInput = (updateInputFieldValue?.include as
        | undefined
        | string[]) ?? [
        ...meta.fields.filter((f) => !f.isPrimaryKey).map((f) => f.name),
        ...Object.keys(meta.relations),
      ];
      const excludeUpdateInput =
        (updateInputFieldValue?.exclude as undefined | string[]) ?? [];
      const updateInputColumns = includeUpdateInput.filter(
        (name) => !excludeUpdateInput.includes(name),
      );

      const modelData: ModelData = {
        meta,
        operations,
        tableSingularAlias,
        tablePluralAlias,
        operationAliases: operationAliasValue,
        filterColumns,
        filterInputColumns,
        updateInputColumns,
        fields: meta.fields,
        primaryFields: meta.primaryFields,
        inputFields: meta.fields.filter((f) =>
          filterInputColumns.includes(f.name),
        ),
        updateInputFields: meta.fields.filter((f) =>
          updateInputColumns.includes(f.name),
        ),
        relations: meta.relations,
        customFields: modelOptions?.customFields ?? allOptions?.customFields,
        executable: modelOptions?.executable ?? allOptions?.executable,
        limit: modelOptions?.limit ?? allOptions?.limit,
        orderBy: modelOptions?.orderBy ?? allOptions?.orderBy,
        where: modelOptions?.where ?? allOptions?.where,
        inputData: modelOptions?.inputData ?? allOptions?.inputData,
        depthLimit: modelOptions?.depthLimit ?? allOptions?.depthLimit,
        allowUnfilteredMutation:
          modelOptions?.allowUnfilteredMutation ??
          allOptions?.allowUnfilteredMutation ??
          false,
        fieldReadable: modelOptions?.fieldReadable ?? allOptions?.fieldReadable,
        beforeExecute: modelOptions?.beforeExecute ?? allOptions?.beforeExecute,
        afterExecute: modelOptions?.afterExecute ?? allOptions?.afterExecute,
      };

      return [modelKey, modelData] as const;
    });

    const modelKeys = entries.map(([k]) => k);
    const include = (options?.use?.include as string[] | undefined) ?? modelKeys;
    const exclude = (options?.use?.exclude as string[] | undefined) ?? [];
    const filterModels = include.filter((name) => !exclude.includes(name));

    return Object.fromEntries(
      entries.filter(([name]) => filterModels.includes(name)),
    );
  }

  getModels(): Record<string, ModelData> {
    if (this.models) return this.models;
    this.models = this.createModelInfo();
    return this.models;
  }

  getInputType(
    modelName: string,
    type: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    options: PothosSchemaTypes.InputObjectTypeOptions<any, any>,
    cacheKey = type,
  ) {
    if (!this.inputType[modelName]) this.inputType[modelName] = {};
    if (this.inputType[modelName][cacheKey]) {
      return this.inputType[modelName][cacheKey];
    }
    const { tableSingularAlias } = this.getModels()[modelName]!;
    const baseName = `${tableSingularAlias}${type}`;
    let graphqlName = baseName;
    let suffix = 2;
    while (
      this.usedInputTypeNames.has(graphqlName) ||
      this.builder.configStore.hasConfig(graphqlName)
    ) {
      graphqlName = `${baseName}_${suffix}`;
      suffix += 1;
    }
    this.usedInputTypeNames.add(graphqlName);
    const input = this.builder.inputRef(graphqlName);
    this.inputType[modelName][cacheKey] = input;
    input.implement(options);
    return input;
  }

  ensureScalar(scalarName: string) {
    if (this.builder.options.pothosPrismaGenerator?.autoScalars === false) {
      return;
    }
    const resolver = AUTO_SCALARS[scalarName];
    if (resolver && !this.builder.configStore.hasConfig(scalarName)) {
      this.builder.addScalarType(scalarName as never, resolver, {});
    }
  }

  resolveContractEnum(field: ContractField): ContractEnum | undefined {
    if (!field.enumName) return undefined;
    if (field.enumNamespace !== undefined) {
      return this.contractEnums[
        getContractEnumKey(field.enumNamespace, field.enumName)
      ];
    }
    const matches = Object.values(this.contractEnums).filter(
      (enumDef) => enumDef.name === field.enumName,
    );
    if (matches.length === 1) {
      return matches[0];
    }
    return undefined;
  }

  getDataType(field: ContractField): string | [string] {
    if (field.enumName) {
      const enumDef = this.resolveContractEnum(field);
      const graphqlName = enumDef?.graphqlName ?? field.enumName;
      if (!this.enums[graphqlName] && enumDef) {
        this.enums[graphqlName] = this.builder.enumType(graphqlName, {
          values: enumDef.values,
        });
      }
      return field.isList ? [graphqlName] : graphqlName;
    }
    const scalar = codecToGraphQLScalar(field.codecId);
    this.ensureScalar(scalar);
    return field.isList ? [scalar] : scalar;
  }

  getInputRelation(
    modelName: string,
    mode: "create" | "update" = "create",
  ) {
    const modelData = this.getModels()[modelName]!;
    const { relations } = modelData;
    const allowedColumns =
      mode === "update"
        ? modelData.updateInputColumns
        : modelData.filterInputColumns;
    const models = this.getModels();

    return Object.entries(relations)
      .filter(([relationName, relation]) => {
        if (!allowedColumns.includes(relationName)) return false;
        if (!models[relation.targetModelKey]) return false;
        return true;
      })
      .map(([relationName, relation]) => {
        const targetModelData = models[relation.targetModelKey]!;
        const targetPrimaryFields = targetModelData.primaryFields;
        const setFields =
          targetPrimaryFields.length > 0
            ? targetPrimaryFields
            : targetModelData.fields.filter((f) =>
                relation.targetFields.includes(f.name),
              );

        const setSuffix = relations[`${relationName}Set`]
          ? `_${relationName}_Set`
          : `_${relationName}Set`;
        const rowInputType = this.getInputType(
          modelName,
          setSuffix,
          {
            fields: (t) =>
              Object.fromEntries(
                setFields.map((col) => [
                  col.name,
                  t.field({
                    type: this.getDataType(col),
                    required: true,
                  }),
                ]),
              ),
          },
          `rel:${relationName}:set`,
        );

        if (!relation.isToMany) {
          const relationInputType = this.getInputType(
            modelName,
            `_${relationName}`,
            {
              fields: (t) => ({
                set: t.field({ type: rowInputType }),
              }),
            },
            `rel:${relationName}:input`,
          );
          return [relationName, relationInputType] as const;
        }

        const targetFkNames = new Set(relation.targetFields);
        const createCols = targetModelData.inputFields.filter(
          (f) => !targetFkNames.has(f.name),
        );

        const createSuffix = relations[`${relationName}Create`]
          ? `_${relationName}_Create`
          : `_${relationName}Create`;
        const rowCreateInputType = this.getInputType(
          modelName,
          createSuffix,
          {
            fields: (t) =>
              Object.fromEntries(
                createCols.map((col) => [
                  col.name,
                  t.field({
                    type: this.getDataType(col),
                    required: !col.nullable && !col.hasDefault,
                  }),
                ]),
              ),
          },
          `rel:${relationName}:create`,
        );

        const relationInputType = this.getInputType(
          modelName,
          `_${relationName}`,
          {
            fields: (t) => ({
              set: t.field({ type: [rowInputType] }),
              connect: t.field({ type: [rowInputType] }),
              disconnect: t.field({ type: [rowInputType] }),
              delete: t.field({ type: [rowInputType] }),
              create: t.field({ type: [rowCreateInputType] }),
            }),
          },
          `rel:${relationName}:input`,
        );
        return [relationName, relationInputType] as const;
      });
  }

  getInputCreate(modelName: string) {
    const { inputFields } = this.getModels()[modelName]!;

    return this.getInputType(modelName, "Create", {
      fields: (t) => {
        const dbFields = inputFields.map((col) => [
          col.name,
          t.field({
            type: this.getDataType(col),
            required: !col.nullable && !col.hasDefault,
          }),
        ]);
        const relayFields = this.getInputRelation(modelName);
        return Object.fromEntries([
          ...dbFields,
          ...relayFields.map(([name, field]) => [
            name,
            t.field({ type: field }),
          ]),
        ]);
      },
    });
  }

  getInputUpdate(modelName: string) {
    const { updateInputFields } = this.getModels()[modelName]!;

    return this.getInputType(modelName, "Update", {
      fields: (t) => {
        const dbFields = updateInputFields.map((col) => [
          col.name,
          t.field({
            type: this.getDataType(col),
          }),
        ]);
        const relayFields = this.getInputRelation(modelName, "update");
        return Object.fromEntries([
          ...dbFields,
          ...relayFields.map(([name, field]) => [
            name,
            t.field({ type: field }),
          ]),
        ]);
      },
    });
  }

  getInputUnique(modelName: string) {
    const { primaryFields } = this.getModels()[modelName]!;

    return this.getInputType(modelName, "Unique", {
      fields: (t) =>
        Object.fromEntries(
          primaryFields.map((col) => [
            col.name,
            t.field({
              type: this.getDataType(col),
              required: true,
            }),
          ]),
        ),
    });
  }

  getInputRelationWhere(modelName: string) {
    const targetWhere = this.getInputWhere(modelName);
    const { fields, relations, filterColumns } = this.getModels()[modelName]!;
    const models = this.getModels();

    return this.getInputType(modelName, "RelationWhere", {
      fields: (t) => {
        return Object.fromEntries([
          ["some", t.field({ type: targetWhere })],
          ["every", t.field({ type: targetWhere })],
          ["none", t.field({ type: targetWhere })],
          ["AND", t.field({ type: [targetWhere] })],
          ["OR", t.field({ type: [targetWhere] })],
          ["NOT", t.field({ type: targetWhere })],
          ...fields
            .filter((f) => filterColumns.includes(f.name))
            .map((f) => [
              f.name,
              t.field({
                type: this.getInputOperator(
                  this.getDataType(f),
                  Boolean(f.enumName),
                ),
              }),
            ]),
          ...Object.entries(relations)
            .filter(
              ([key, rel]) =>
                filterColumns.includes(key) && models[rel.targetModelKey],
            )
            .map(([key, rel]) => [
              key,
              t.field({
                type: this.getInputRelationWhere(rel.targetModelKey),
              }),
            ]),
        ]);
      },
    });
  }

  getInputWhere(modelName: string) {
    const { fields, relations, filterColumns } = this.getModels()[modelName]!;
    const models = this.getModels();

    const inputWhere = this.getInputType(modelName, "Where", {
      fields: (t) => {
        const selfRef = this.inputType[modelName]!["Where"]!;
        return Object.fromEntries([
          ["AND", t.field({ type: [selfRef] })],
          ["OR", t.field({ type: [selfRef] })],
          ["NOT", t.field({ type: selfRef })],
          ...fields
            .filter((f) => filterColumns.includes(f.name))
            .map((f) => [
              f.name,
              t.field({
                type: this.getInputOperator(
                  this.getDataType(f),
                  Boolean(f.enumName),
                ),
              }),
            ]),
          ...Object.entries(relations)
            .filter(
              ([key, rel]) =>
                filterColumns.includes(key) && models[rel.targetModelKey],
            )
            .map(([key, rel]) => {
              return [
                key,
                t.field({
                  type: this.getInputRelationWhere(rel.targetModelKey),
                }),
              ];
            }),
        ]);
      },
    });
    return inputWhere;
  }

  getInputOrderBy(modelName: string) {
    const { fields, filterColumns } = this.getModels()[modelName]!;

    return this.getInputType(modelName, "OrderBy", {
      fields: (t) => {
        return Object.fromEntries(
          fields
            .filter((f) => filterColumns.includes(f.name) && !f.isList)
            .map((f) => [
              f.name,
              t.field({
                type: this.enums["OrderBy"]!,
              }),
            ]),
        );
      },
    });
  }

  getInputOperator(type: string | [string], isEnum = false) {
    const isArray = Array.isArray(type);
    const cacheKey = isArray ? `[${type[0]}]` : type;
    const existing = this.inputOperators[cacheKey];
    if (existing) return existing;

    const preferredBase = isArray
      ? this.enums[`Array${type[0]}`] ||
        this.builder.configStore.hasConfig(`Array${type[0]}`)
        ? `List_${type[0]}InputOperator`
        : `Array${type[0]}InputOperator`
      : `${type}InputOperator`;

    let operatorName = preferredBase;
    let suffix = 2;
    while (
      this.usedInputOperatorNames.has(operatorName) ||
      this.builder.configStore.hasConfig(operatorName)
    ) {
      operatorName = `${preferredBase}_${suffix}`;
      suffix += 1;
    }
    this.usedInputOperatorNames.add(operatorName);

    const input = createInputOperator(this.builder, type, {
      isEnum,
      name: operatorName,
    });
    this.inputOperators[cacheKey] = input;
    return input;
  }

  createInputType() {
    const builder = this.builder;

    if (!builder.configStore.hasConfig("OrderBy")) {
      this.enums["OrderBy"] = builder.enumType("OrderBy", {
        values: {
          Asc: { value: "asc" },
          Desc: { value: "desc" },
        },
      });
    } else {
      this.enums["OrderBy"] = "OrderBy" as never;
    }
  }
}
