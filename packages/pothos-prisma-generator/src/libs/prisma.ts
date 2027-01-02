import { and, not, or } from "@prisma/orm-family-sql/orm-client";

export interface ContractField {
  name: string;
  column: string;
  codecId: string;
  nullable: boolean;
  isList: boolean;
  hasDefault: boolean;
  isPrimaryKey: boolean;
  enumName?: string;
  enumNamespace?: string;
}

export interface ContractRelation {
  name: string;
  cardinality: string;
  isToMany: boolean;
  nullable: boolean;
  targetModel: string;
  targetNamespace: string;
  targetModelKey: string;
  localFields: string[];
  targetFields: string[];
}

export interface ContractEnum {
  enumKey: string;
  name: string;
  namespace: string;
  graphqlName: string;
  values: string[];
}

export function getContractEnumKey(
  namespace: string,
  enumName: string,
): string {
  return `${namespace}.${enumName}`;
}

function toGraphQLSafeName(
  namespace: string,
  name: string,
  fallbackPrefix: string,
): string {
  let safe = `${namespace}_${name}`.replace(/[^_0-9A-Za-z]/g, "_");
  if (!safe || /^[0-9]/.test(safe)) {
    safe = `${fallbackPrefix}_${safe}`;
  }
  if (safe.startsWith("__")) {
    safe = `${fallbackPrefix}_${safe.replace(/^_+/, "")}`;
  }
  return safe;
}

export interface ContractModelMeta {
  modelKey: string;
  modelName: string;
  namespace: string;
  graphqlName: string;
  table: string;
  fields: ContractField[];
  primaryFields: ContractField[];
  relations: Record<string, ContractRelation>;
}

type RawContract = {
  domain?: {
    namespaces?: Record<
      string,
      {
        enum?: Record<
          string,
          {
            members?: { name: string; value?: string }[];
          }
        >;
        models?: Record<
          string,
          {
            fields?: Record<
              string,
              {
                nullable?: boolean;
                many?: { elementNullable?: boolean } | boolean;
                type?: { codecId?: string; kind?: string };
                valueSet?: {
                  entityKind?: string;
                  entityName?: string;
                  namespaceId?: string;
                };
              }
            >;
            relations?: Record<
              string,
              {
                cardinality?: string;
                nullable?: boolean;
                on?: {
                  localFields?: readonly string[];
                  targetFields?: readonly string[];
                };
                to?: {
                  model: string;
                  namespace: string;
                };
              }
            >;
            storage?: {
              table?: string;
              namespaceId?: string;
              fields?: Record<string, { column: string }>;
            };
          }
        >;
      }
    >;
  };
  storage?: {
    namespaces?: Record<
      string,
      {
        entries?: {
          table?: Record<
            string,
            {
              columns?: Record<
                string,
                {
                  default?: unknown;
                  nullable?: boolean;
                }
              >;
              primaryKey?: {
                columns?: readonly string[];
              };
            }
          >;
        };
      }
    >;
  };
};

export function extractContractMeta(contract: unknown): {
  models: Record<string, ContractModelMeta>;
  enums: Record<string, ContractEnum>;
} {
  const raw = contract as RawContract;
  const namespaces = raw?.domain?.namespaces ?? {};
  const namespaceNames = Object.keys(namespaces);

  // Align modelKey with @pothos/plugin-prisma-next: `namespace.Model` whenever
  // the contract defines multiple namespaces, otherwise bare `Model`.
  const getModelKey = (namespace: string, modelName: string) =>
    namespaceNames.length > 1 ? `${namespace}.${modelName}` : modelName;

  // Track all GraphQL type names assigned to models/enums so none collide with
  // each other or with the generator's built-in `OrderBy` enum.
  const usedGraphQLNames = new Set<string>(["OrderBy"]);

  // Collect all models across namespaces and assign deterministic GraphQL-safe names
  const modelEntries: {
    modelKey: string;
    modelName: string;
    namespace: string;
  }[] = [];
  const modelNameCounts = new Map<string, number>();

  for (const [nsName, ns] of Object.entries(namespaces)) {
    for (const modelName of Object.keys(ns.models ?? {})) {
      modelNameCounts.set(modelName, (modelNameCounts.get(modelName) ?? 0) + 1);
      modelEntries.push({
        modelKey: getModelKey(nsName, modelName),
        modelName,
        namespace: nsName,
      });
    }
  }

  const modelGraphQLNames = new Map<string, string>();
  const collidingModelEntries: typeof modelEntries = [];

  for (const entry of modelEntries) {
    if (
      (modelNameCounts.get(entry.modelName) ?? 0) === 1 &&
      !usedGraphQLNames.has(entry.modelName)
    ) {
      modelGraphQLNames.set(entry.modelKey, entry.modelName);
      usedGraphQLNames.add(entry.modelName);
    } else {
      collidingModelEntries.push(entry);
    }
  }

  collidingModelEntries.sort((a, b) => {
    if (a.namespace !== b.namespace) {
      return a.namespace < b.namespace ? -1 : 1;
    }
    if (a.modelName !== b.modelName) {
      return a.modelName < b.modelName ? -1 : 1;
    }
    return 0;
  });

  for (const entry of collidingModelEntries) {
    const baseName = toGraphQLSafeName(entry.namespace, entry.modelName, "Model");
    let candidate = baseName;
    let suffix = 2;
    while (usedGraphQLNames.has(candidate)) {
      candidate = `${baseName}_${suffix}`;
      suffix += 1;
    }
    usedGraphQLNames.add(candidate);
    modelGraphQLNames.set(entry.modelKey, candidate);
  }

  // Collect all enums across namespaces and detect bare-name / reserved-name collisions
  const enumEntries: {
    enumKey: string;
    name: string;
    namespace: string;
    values: string[];
  }[] = [];
  const enumNameCounts = new Map<string, number>();

  for (const [nsName, ns] of Object.entries(namespaces)) {
    for (const [enumName, enumDef] of Object.entries(ns.enum ?? {})) {
      enumNameCounts.set(enumName, (enumNameCounts.get(enumName) ?? 0) + 1);
      enumEntries.push({
        enumKey: getContractEnumKey(nsName, enumName),
        name: enumName,
        namespace: nsName,
        values: (enumDef.members ?? []).map((m) => m.name),
      });
    }
  }

  const graphqlNames = new Map<string, string>();
  const collidingEnumEntries: typeof enumEntries = [];

  // Preserve bare enum names when there is no collision across namespaces or reserved names
  for (const entry of enumEntries) {
    if (
      (enumNameCounts.get(entry.name) ?? 0) === 1 &&
      !usedGraphQLNames.has(entry.name)
    ) {
      graphqlNames.set(entry.enumKey, entry.name);
      usedGraphQLNames.add(entry.name);
    } else {
      collidingEnumEntries.push(entry);
    }
  }

  // Assign deterministic, unique GraphQL-safe names where bare enum names collide
  collidingEnumEntries.sort((a, b) => {
    if (a.namespace !== b.namespace) {
      return a.namespace < b.namespace ? -1 : 1;
    }
    if (a.name !== b.name) {
      return a.name < b.name ? -1 : 1;
    }
    return 0;
  });

  for (const entry of collidingEnumEntries) {
    const baseName = toGraphQLSafeName(entry.namespace, entry.name, "Enum");
    let candidate = baseName;
    let suffix = 2;
    while (usedGraphQLNames.has(candidate)) {
      candidate = `${baseName}_${suffix}`;
      suffix += 1;
    }
    usedGraphQLNames.add(candidate);
    graphqlNames.set(entry.enumKey, candidate);
  }

  const enums: Record<string, ContractEnum> = {};
  for (const entry of enumEntries) {
    enums[entry.enumKey] = {
      ...entry,
      graphqlName: graphqlNames.get(entry.enumKey)!,
    };
  }

  const models: Record<string, ContractModelMeta> = {};

  for (const [nsName, ns] of Object.entries(namespaces)) {
    for (const [modelName, modelDef] of Object.entries(ns.models ?? {})) {
      const modelKey = getModelKey(nsName, modelName);
      const storageNsId = modelDef.storage?.namespaceId ?? nsName;
      const tableName = modelDef.storage?.table ?? modelName;
      const storageTable =
        raw.storage?.namespaces?.[storageNsId]?.entries?.table?.[tableName];
      const pkColumns = new Set(storageTable?.primaryKey?.columns ?? []);

      const fields: ContractField[] = Object.entries(modelDef.fields ?? {}).map(
        ([fieldName, fieldDef]) => {
          const columnName =
            modelDef.storage?.fields?.[fieldName]?.column ?? fieldName;
          const storageCol = storageTable?.columns?.[columnName];
          const isList = Boolean(fieldDef.many);
          const enumName =
            fieldDef.valueSet?.entityKind === "enum"
              ? fieldDef.valueSet.entityName
              : undefined;
          const enumNamespace =
            enumName !== undefined
              ? (fieldDef.valueSet?.namespaceId ?? nsName)
              : undefined;
          return {
            name: fieldName,
            column: columnName,
            codecId: fieldDef.type?.codecId ?? "pg/text@1",
            nullable: Boolean(fieldDef.nullable),
            isList,
            hasDefault: storageCol?.default !== undefined,
            isPrimaryKey: pkColumns.has(columnName),
            enumName,
            enumNamespace,
          };
        },
      );

      const primaryFields = fields.filter((f) => f.isPrimaryKey);

      const relations: Record<string, ContractRelation> = {};
      for (const [relName, relDef] of Object.entries(
        modelDef.relations ?? {},
      )) {
        if (!relDef.to) continue;
        const cardinality = relDef.cardinality ?? "N:1";
        const isToMany = cardinality === "1:N" || cardinality === "N:M";
        relations[relName] = {
          name: relName,
          cardinality,
          isToMany,
          nullable: Boolean(relDef.nullable),
          targetModel: relDef.to.model,
          targetNamespace: relDef.to.namespace,
          targetModelKey: getModelKey(relDef.to.namespace, relDef.to.model),
          localFields: [...(relDef.on?.localFields ?? [])],
          targetFields: [...(relDef.on?.targetFields ?? [])],
        };
      }

      models[modelKey] = {
        modelKey,
        modelName,
        namespace: nsName,
        graphqlName: modelGraphQLNames.get(modelKey)!,
        table: tableName,
        fields,
        primaryFields,
        relations,
      };
    }
  }

  return { models, enums };
}

export function codecToGraphQLScalar(codecId: string): string {
  if (codecId.startsWith("pg/bool")) return "Boolean";
  if (
    codecId.startsWith("pg/int2") ||
    codecId.startsWith("pg/int4") ||
    codecId === "pg/int@1" ||
    codecId === "sql/int@1"
  ) {
    return "Int";
  }
  if (
    codecId.startsWith("pg/int8") ||
    codecId.startsWith("pg/unboundedint")
  ) {
    return "BigInt";
  }
  if (
    codecId.startsWith("pg/float") ||
    codecId === "sql/float@1"
  ) {
    return "Float";
  }
  if (codecId.startsWith("pg/numeric") || codecId.startsWith("pg/money")) {
    return "Decimal";
  }
  if (codecId.startsWith("pg/bytea")) return "Bytes";
  if (codecId.startsWith("pg/json")) return "Json";
  if (
    codecId.startsWith("pg/timestamp") ||
    codecId.startsWith("pg/timestamptz")
  ) {
    return "DateTime";
  }
  if (codecId.startsWith("pg/date")) return "Date";
  return "String";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getModelCollection(client: any, meta: ContractModelMeta): any {
  const orm = client?.orm ?? client;
  if (orm?.[meta.namespace]?.[meta.modelName]) {
    return orm[meta.namespace][meta.modelName];
  }
  if (orm?.[meta.modelKey]) {
    return orm[meta.modelKey];
  }
  throw new Error(
    `Prisma ORM collection not found for ${meta.namespace}.${meta.modelName}`,
  );
}

export async function runInTransaction<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fn: (txClient: any) => Promise<T>,
): Promise<T> {
  if (typeof client?.transaction === "function") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return client.transaction((tx: any) => fn(tx));
  }
  return fn(client);
}

const OPERATOR_KEYS = new Set([
  "eq",
  "ne",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "notIn",
  "like",
  "notLike",
  "ilike",
  "notIlike",
  "contains",
  "notContains",
  "startsWith",
  "endsWith",
  "icontains",
  "notIcontains",
  "istartsWith",
  "iendsWith",
  "isNull",
  "isNotNull",
]);

function escapeLike(val: unknown): string {
  return String(val).replace(/[\\%_]/g, "\\$&");
}

function isOperatorObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  if (val instanceof Date || ArrayBuffer.isView(val)) return false;
  const keys = Object.keys(val);
  return keys.length > 0 && keys.every((k) => OPERATOR_KEYS.has(k));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildFieldExpressions(col: any, opObj: Record<string, unknown>): any[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const exprs: any[] = [];
  const callIlike = (pattern: string) =>
    typeof col.ilike === "function" ? col.ilike(pattern) : col.like(pattern);

  for (const [op, val] of Object.entries(opObj)) {
    if (val === undefined) continue;
    switch (op) {
      case "eq":
        exprs.push(val === null ? col.isNull() : col.eq(val));
        break;
      case "ne":
        exprs.push(val === null ? col.isNotNull() : col.neq(val));
        break;
      case "gt":
        exprs.push(col.gt(val));
        break;
      case "gte":
        exprs.push(col.gte(val));
        break;
      case "lt":
        exprs.push(col.lt(val));
        break;
      case "lte":
        exprs.push(col.lte(val));
        break;
      case "in":
        exprs.push(col.in(val));
        break;
      case "notIn":
        exprs.push(col.notIn(val));
        break;
      case "like":
        exprs.push(col.like(val));
        break;
      case "notLike":
        exprs.push(not(col.like(val)));
        break;
      case "ilike":
        exprs.push(callIlike(String(val)));
        break;
      case "notIlike":
        exprs.push(not(callIlike(String(val))));
        break;
      case "contains":
        exprs.push(col.like(`%${escapeLike(val)}%`));
        break;
      case "notContains":
        exprs.push(not(col.like(`%${escapeLike(val)}%`)));
        break;
      case "startsWith":
        exprs.push(col.like(`${escapeLike(val)}%`));
        break;
      case "endsWith":
        exprs.push(col.like(`%${escapeLike(val)}`));
        break;
      case "icontains":
        exprs.push(callIlike(`%${escapeLike(val)}%`));
        break;
      case "notIcontains":
        exprs.push(not(callIlike(`%${escapeLike(val)}%`)));
        break;
      case "istartsWith":
        exprs.push(callIlike(`${escapeLike(val)}%`));
        break;
      case "iendsWith":
        exprs.push(callIlike(`%${escapeLike(val)}`));
        break;
      case "isNull":
        exprs.push(val ? col.isNull() : col.isNotNull());
        break;
      case "isNotNull":
        exprs.push(val ? col.isNotNull() : col.isNull());
        break;
    }
  }
  return exprs;
}

/**
 * Converts a GraphQL/config FilterObject into a Prisma ORM 8 where expression.
 */
export function buildWhereExpression(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  modelAccessor: any,
  whereObj: Record<string, unknown>,
  modelMeta: ContractModelMeta,
  allModels: Record<string, ContractModelMeta>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conditions: any[] = [];

  for (const [key, value] of Object.entries(whereObj)) {
    if (value === undefined) continue;

    if (key === "AND" && Array.isArray(value)) {
      const sub = value
        .map((item) =>
          item && typeof item === "object"
            ? buildWhereExpression(
                modelAccessor,
                item as Record<string, unknown>,
                modelMeta,
                allModels,
              )
            : undefined,
        )
        .filter(Boolean);
      if (sub.length === 1) {
        conditions.push(sub[0]);
      } else if (sub.length > 1) {
        conditions.push(and(...sub));
      }
      continue;
    }

    if (key === "OR" && Array.isArray(value)) {
      const sub = value
        .map((item) =>
          item && typeof item === "object"
            ? buildWhereExpression(
                modelAccessor,
                item as Record<string, unknown>,
                modelMeta,
                allModels,
              )
            : undefined,
        )
        .filter(Boolean);
      if (sub.length === 1) {
        conditions.push(sub[0]);
      } else if (sub.length > 1) {
        conditions.push(or(...sub));
      }
      continue;
    }

    if (key === "NOT" && value && typeof value === "object") {
      const sub = buildWhereExpression(
        modelAccessor,
        value as Record<string, unknown>,
        modelMeta,
        allModels,
      );
      if (sub) {
        conditions.push(not(sub));
      }
      continue;
    }

    const rel = modelMeta.relations[key];
    if (rel && value && typeof value === "object") {
      const targetMeta = allModels[rel.targetModelKey];
      const relAccessor = modelAccessor[key];
      if (targetMeta && relAccessor && typeof relAccessor.some === "function") {
        const relObj = value as Record<string, unknown>;
        const { some, every, none, ...directFilter } = relObj;
        const hasQuantifier =
          some !== undefined || every !== undefined || none !== undefined;

        const buildRelPredicate = (subFilter: Record<string, unknown>) =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (targetAccessor: any) =>
            buildWhereExpression(
              targetAccessor,
              subFilter,
              targetMeta,
              allModels,
            );

        if (some !== undefined && some && typeof some === "object") {
          const subObj = some as Record<string, unknown>;
          conditions.push(
            Object.keys(subObj).length === 0
              ? relAccessor.some()
              : relAccessor.some(buildRelPredicate(subObj)),
          );
        }
        if (
          every !== undefined &&
          every &&
          typeof every === "object" &&
          typeof relAccessor.every === "function"
        ) {
          const subObj = every as Record<string, unknown>;
          if (Object.keys(subObj).length > 0) {
            conditions.push(relAccessor.every(buildRelPredicate(subObj)));
          }
        }
        if (
          none !== undefined &&
          none &&
          typeof none === "object" &&
          typeof relAccessor.none === "function"
        ) {
          const subObj = none as Record<string, unknown>;
          conditions.push(
            Object.keys(subObj).length === 0
              ? relAccessor.none()
              : relAccessor.none(buildRelPredicate(subObj)),
          );
        }
        if (!hasQuantifier || Object.keys(directFilter).length > 0) {
          const filterToUse = hasQuantifier ? directFilter : relObj;
          if (Object.keys(filterToUse).length > 0) {
            conditions.push(relAccessor.some(buildRelPredicate(filterToUse)));
          }
        }
      }
      continue;
    }

    const col = modelAccessor[key];
    if (!col) continue;

    if (isOperatorObject(value)) {
      const exprs = buildFieldExpressions(col, value);
      if (exprs.length === 1) {
        conditions.push(exprs[0]);
      } else if (exprs.length > 1) {
        conditions.push(and(...exprs));
      }
    } else if (value === null) {
      conditions.push(col.isNull());
    } else {
      conditions.push(col.eq(value));
    }
  }

  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

export function createWhereCallback(
  whereObj: object | undefined,
  modelMeta: ContractModelMeta,
  allModels: Record<string, ContractModelMeta>,
) {
  if (!whereObj || Object.keys(whereObj).length === 0) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (accessor: any) => {
    const expr = buildWhereExpression(
      accessor,
      whereObj as Record<string, unknown>,
      modelMeta,
      allModels,
    );
    return expr;
  };
}

export function applyQueryOptionsToCollection(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  collection: any,
  options: {
    where?: object;
    orderBy?: Record<string, "asc" | "desc">;
    limit?: number;
    offset?: number;
  },
  modelMeta: ContractModelMeta,
  allModels: Record<string, ContractModelMeta>,
) {
  let current = collection;
  const whereCb = createWhereCallback(options.where, modelMeta, allModels);
  if (whereCb) {
    current = current.where(whereCb);
  }
  if (options.orderBy && Object.keys(options.orderBy).length > 0) {
    const entries = Object.entries(options.orderBy);
    current = current.orderBy(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      entries.map(([field, dir]) => (f: any) =>
        dir === "desc" ? f[field].desc() : f[field].asc(),
      ),
    );
  }
  if (options.limit !== undefined) {
    current = current.limit(options.limit);
  }
  if (options.offset !== undefined) {
    current = current.offset(options.offset);
  }
  return current;
}
