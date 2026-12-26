const ops = <T extends string>(...args: T[]) => args;

/**
 * Operations related to finding records.
 */
export const OperationFind = ops("findFirst", "findMany", "findUnique");

/**
 * Operations related to querying records (find, count, and aggregate).
 */
export const OperationQuery = ops(...OperationFind, "count", "aggregate");

/**
 * Operations related to creating records.
 */
export const OperationCreate = ops("createOne", "createMany");

/**
 * Operations related to upserting records.
 */
export const OperationUpsert = ops("upsertOne");

/**
 * Operations related to updating records.
 */
export const OperationUpdate = ops("update", "updateOne");

/**
 * Operations related to deleting records.
 */
export const OperationDelete = ops("delete", "deleteOne");

/**
 * All mutation operations (create, update, delete, upsert).
 */
export const OperationMutation = ops(
  ...OperationCreate,
  ...OperationUpdate,
  ...OperationDelete,
  ...OperationUpsert,
);

/**
 * Basic operations supported by the generator (query and mutation).
 */
export const OperationBasic = ops(...OperationQuery, ...OperationMutation);

/**
 * All available operations, including categories and basic operations.
 */
export const OperationAll = ops(
  "find",
  "create",
  "upsert",
  "update",
  "delete",
  "query",
  "mutation",
  ...OperationBasic,
);

/**
 * Type representing a single operation or an operation category like "all".
 */
export type Operation = (typeof OperationAll)[number] | "all";

/**
 * Expands a list of operations (which may include categories like "all", "find")
 * into a flat array of basic operations (e.g., "findFirst", "createOne").
 */
export const expandOperations = (operations: Operation[]) => {
  return operations.flatMap<(typeof OperationBasic)[number]>((v) =>
    v === "all"
      ? OperationBasic
      : v === "find"
        ? OperationFind
        : v === "create"
          ? OperationCreate
          : v === "upsert"
            ? OperationUpsert
            : v === "update"
              ? OperationUpdate
              : v === "delete"
                ? OperationDelete
                : v === "query"
                  ? OperationQuery
                  : v === "mutation"
                    ? OperationMutation
                    : [v],
  );
};

/**
 * Checks if a given operation (or operation category) is included in a list of operations.
 */
export const isOperation = (
  operations: Operation[] | Operation,
  operation: Operation,
) => {
  const aOperations = new Set(
    expandOperations(Array.isArray(operations) ? operations : [operations]),
  );
  const bOperations = expandOperations([operation]);
  return bOperations.every((v) => aOperations.has(v));
};
