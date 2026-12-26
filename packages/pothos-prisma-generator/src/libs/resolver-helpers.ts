import type { ModelData } from "../generator.js";
import type { OperationBasic } from "./operations.js";
import type { ResolvedOperationParams } from "./permissions.js";
import type { ContractField, ContractRelation } from "./prisma.js";

export async function runWithHooks<T>(
  modelData: ModelData,
  params: {
    ctx: object;
    modelName: string;
    operation: (typeof OperationBasic)[number];
    args: Record<string, unknown>;
  },
  executor: () => Promise<T>,
): Promise<T> {
  if (modelData.beforeExecute) {
    await modelData.beforeExecute(params);
  }
  const result = await executor();
  if (modelData.afterExecute) {
    const hooked = await modelData.afterExecute({ ...params, result });
    if (hooked !== undefined) {
      return hooked as T;
    }
  }
  return result;
}

export type QueryArgs = {
  offset?: number;
  limit?: number;
  where?: object;
  orderBy?: object[];
};

export function sanitizeWhere(where: unknown): unknown {
  if (where === undefined) return undefined;
  if (where === null) return null;
  if (typeof where !== "object") return where;
  if (where instanceof Date || ArrayBuffer.isView(where)) return where;
  if (Array.isArray(where)) {
    const arr = where.map(sanitizeWhere).filter((v) => v !== undefined);
    return arr.length > 0 ? arr : undefined;
  }
  const entries = Object.entries(where)
    .map(([key, val]) => {
      if (
        (key === "some" || key === "none") &&
        val &&
        typeof val === "object" &&
        !Array.isArray(val) &&
        Object.keys(val).length === 0
      ) {
        return [key, {}] as [string, unknown];
      }
      const sanitizedVal = sanitizeWhere(val);
      if (sanitizedVal === undefined) return undefined;
      return [key, sanitizedVal] as [string, unknown];
    })
    .filter((entry): entry is [string, unknown] => entry !== undefined);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function normalizeOrderBy(
  orderBy?: (Record<string, unknown> | null | undefined)[] | null,
): Record<string, "asc" | "desc"> | undefined {
  if (!orderBy || orderBy.length === 0) return undefined;
  const entries: [string, "asc" | "desc"][] = [];
  for (const item of orderBy) {
    if (!item || typeof item !== "object") continue;
    for (const [key, dir] of Object.entries(item)) {
      if (dir === "asc" || dir === "desc") {
        entries.push([key, dir]);
      }
    }
  }
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function combineWhere(
  argsWhere?: unknown,
  paramsWhere?: unknown,
): object | undefined {
  const a = sanitizeWhere(argsWhere);
  const p = sanitizeWhere(paramsWhere);

  if (a && p) return { AND: [a, p] };
  return (a ?? p) as object | undefined;
}

export function prepareQueryOptions(
  args: QueryArgs,
  params: ResolvedOperationParams,
  isMany: boolean,
) {
  const where = combineWhere(args.where, params.where);

  const orderBy =
    normalizeOrderBy(
      args.orderBy as (Record<string, unknown> | null | undefined)[] | undefined,
    ) ?? params.orderBy;

  const queryOptions: {
    where?: object;
    orderBy?: Record<string, "asc" | "desc">;
    limit?: number;
    offset?: number;
  } = {};

  if (where) {
    queryOptions.where = where;
  }
  if (orderBy && Object.keys(orderBy).length > 0) {
    queryOptions.orderBy = orderBy as Record<string, "asc" | "desc">;
  }
  if (args.offset != null) {
    queryOptions.offset = Math.max(0, args.offset);
  }
  if (isMany) {
    const requestedLimit =
      args.limit != null ? Math.max(0, args.limit) : undefined;
    const limit =
      params.limit != null && requestedLimit != null
        ? Math.min(params.limit, requestedLimit)
        : (params.limit ?? requestedLimit);
    if (limit !== undefined) {
      queryOptions.limit = limit;
    }
  } else if (args.limit != null) {
    queryOptions.limit = Math.max(0, args.limit);
  }

  return queryOptions;
}

export function separateInput(
  input: Record<string, unknown>,
  fields: ContractField[],
  relations: Record<string, ContractRelation>,
  serverInput?: Record<string, unknown>,
) {
  const dbColumnsInput: Record<string, unknown> = {};
  const relationFieldsMap = new Map<string, unknown>();

  const applyEntries = (source: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (fields.some((f) => f.name === key)) {
        dbColumnsInput[key] = value;
      } else if (relations[key]) {
        const rel = relations[key];
        if (
          !rel.isToMany &&
          value &&
          typeof value === "object" &&
          "set" in value
        ) {
          const setVal = (value as { set?: Record<string, unknown> | null })
            .set;
          if (setVal === null) {
            for (const localField of rel.localFields) {
              dbColumnsInput[localField] = null;
            }
          } else if (setVal) {
            rel.localFields.forEach((localField, index) => {
              const targetField = rel.targetFields[index];
              if (targetField && setVal[targetField] !== undefined) {
                dbColumnsInput[localField] = setVal[targetField];
              }
            });
          }
        } else {
          relationFieldsMap.set(key, value);
        }
      }
    }
  };

  applyEntries(input);
  if (serverInput) {
    applyEntries(serverInput);
  }

  return {
    dbColumnsInput,
    relationFieldsInput: [...relationFieldsMap.entries()],
  };
}
