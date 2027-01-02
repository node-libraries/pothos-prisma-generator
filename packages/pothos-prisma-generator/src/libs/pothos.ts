const NON_ORDERABLE_SCALARS = new Set(["Boolean", "Json", "Bytes"]);

export const createInputOperator = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  builder: PothosSchemaTypes.SchemaBuilder<any>,
  type: string | [string],
  options?: { isEnum?: boolean; name?: string },
) => {
  const isArray = Array.isArray(type);
  const typeName = isArray ? `Array${type[0]}` : type;
  const name = options?.name ?? `${typeName}InputOperator`;
  const isString = !isArray && type === "String";
  const isOrderable =
    !isArray && !options?.isEnum && !NON_ORDERABLE_SCALARS.has(type);

  const inputType = builder.inputType(name, {
    fields: (t) => ({
      eq: t.field({ type }),
      ne: t.field({ type }),
      ...(isOrderable
        ? {
            gt: t.field({ type }),
            gte: t.field({ type }),
            lt: t.field({ type }),
            lte: t.field({ type }),
          }
        : {}),
      ...(isString
        ? {
            like: t.field({ type }),
            notLike: t.field({ type }),
            ilike: t.field({ type }),
            notIlike: t.field({ type }),
            contains: t.field({ type }),
            notContains: t.field({ type }),
            startsWith: t.field({ type }),
            endsWith: t.field({ type }),
            icontains: t.field({ type }),
            notIcontains: t.field({ type }),
            istartsWith: t.field({ type }),
            iendsWith: t.field({ type }),
          }
        : {}),
      isNull: t.boolean(),
      isNotNull: t.boolean(),
      ...(isArray
        ? {}
        : {
            in: t.field({ type: [type] as never }),
            notIn: t.field({ type: [type] as never }),
          }),
    }),
  });
  return inputType;
};
