import type { FieldRef, SchemaTypes } from "@pothos/core";
import type {
  ModelKey,
  PrismaObjectFieldBuilder as _PrismaObjectFieldBuilder,
  Row,
} from "@pothos/plugin-prisma-next";
import type { Operation, OperationBasic } from "./libs/operations.js";
import type { PothosPrismaGenerator } from "./PothosPrismaGenerator.js";

declare global {
  export namespace PothosSchemaTypes {
    export interface Plugins<
      Types extends SchemaTypes,
      T extends object = object,
    > {
      pothosPrismaGenerator: PothosPrismaGenerator<Types, T>;
    }

    type PrismaModelNames<Types extends SchemaTypes> = ModelKey<Types> & string;

    type PrismaModelRow<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = Row<Types, U>;

    type PrismaModelFieldNames<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = keyof PrismaModelRow<Types, U> & string;

    type PrismaModelParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      modelName: U;
    };

    type PrismaInputFieldParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      modelName: U;
      operation: "create" | "update";
    };

    type PrismaFieldReadableParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      ctx: Types["Context"];
      modelName: U;
      fieldName: string;
      parent: PrismaModelRow<Types, U>;
    };

    type PrismaBeforeExecuteParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      ctx: Types["Context"];
      modelName: U;
      operation: (typeof OperationBasic)[number];
      args: Record<string, unknown>;
    };

    type PrismaAfterExecuteParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      ctx: Types["Context"];
      modelName: U;
      operation: (typeof OperationBasic)[number];
      args: Record<string, unknown>;
      result: unknown;
    };

    type PrismaOperationParams<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > = {
      ctx: Types["Context"];
      modelName: U;
      operation: (typeof OperationBasic)[number];
    };

    type PrismaIncludeExclude<T> =
      | { include: T[]; exclude?: undefined }
      | { exclude: T[]; include?: undefined };

    type PrismaAliasConfiguration = {
      singular?: string;
      plural?: string;
      operations?: { [key in (typeof OperationBasic)[number]]?: string };
    };

    type PrismaOperationSelection =
      | {
          include?: Operation[];
          exclude?: Operation[];
        }
      | undefined;

    type PrismaFilterOperator<T> = {
      eq?: T | null;
      ne?: T | null;
      gt?: T;
      gte?: T;
      lt?: T;
      lte?: T;
      in?: T[];
      notIn?: T[];
      like?: T;
      notLike?: T;
      ilike?: T;
      notIlike?: T;
      contains?: T;
      notContains?: T;
      startsWith?: T;
      endsWith?: T;
      icontains?: T;
      notIcontains?: T;
      istartsWith?: T;
      iendsWith?: T;
      isNull?: boolean;
      isNotNull?: boolean;
    };

    type PrismaFilterObject<T> = {
      [K in keyof T]?: T[K] | PrismaFilterOperator<NonNullable<T[K]>>;
    } & {
      AND?: PrismaFilterObject<T>[];
      OR?: PrismaFilterObject<T>[];
      NOT?: PrismaFilterObject<T>;
      [key: string]: unknown;
    };

    type PrismaOrderByReturn<ColType extends string> =
      | { [P in ColType]?: "asc" | "desc" }
      | undefined;

    type PrismaMaybePromise<T> = T | Promise<T>;

    export interface PrismaGeneratorModelOptions<
      Types extends SchemaTypes,
      U extends PrismaModelNames<Types>,
    > {
      /**
       * Define which fields to include or exclude for the model.
       */
      fields?: <T extends U>(
        params: PrismaModelParams<Types, T>,
      ) => PrismaIncludeExclude<string> | undefined;

      /**
       * Define which operations (findMany, findFirst, etc.) to generate.
       */
      operations?: <T extends U>(
        params: PrismaModelParams<Types, T>,
      ) => PrismaOperationSelection;

      /**
       * Customize names for types and operations generated for the model.
       */
      aliases?: <T extends U>(
        params: PrismaModelParams<Types, T>,
      ) => PrismaAliasConfiguration;

      /**
       * Define which fields to include or exclude in the create/update input types.
       */
      inputFields?: <T extends U>(
        params: PrismaInputFieldParams<Types, T>,
      ) => PrismaIncludeExclude<string> | undefined;

      /**
       * Add custom GraphQL fields to the generated model object type.
       */
      customFields?: (
        t: _PrismaObjectFieldBuilder<Types, U, PrismaModelRow<Types, U>>,
      ) => Record<string, FieldRef<Types>>;

      /**
       * Limit the depth of nested relations in queries.
       */
      depthLimit?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<number | undefined>;

      /**
       * Determine if an operation is executable based on the context.
       */
      executable?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<boolean | undefined>;

      /**
       * Set a default/maximum limit for the number of records returned.
       */
      limit?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<number | undefined>;

      /**
       * Define the default sort order for queries.
       */
      orderBy?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<
        PrismaOrderByReturn<PrismaModelFieldNames<Types, U>>
      >;

      /**
       * Define mandatory filters for queries and mutations.
       */
      where?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<
        PrismaFilterObject<PrismaModelRow<Types, U>> | undefined
      >;

      /**
       * Provide server-side default or injected values for create/update inputs.
       */
      inputData?: <T extends U>(
        params: PrismaOperationParams<Types, T>,
      ) => PrismaMaybePromise<
        Partial<PrismaModelRow<Types, U>> & Record<string, unknown> | undefined
      >;

      /**
       * Allow update/delete mutations without any where filter (client or server).
       * Defaults to false to prevent accidental full-table updates/deletes.
       */
      allowUnfilteredMutation?: boolean;

      /**
       * Dynamically control whether a scalar field can be read for a given record and context.
       * Returning false masks the field value as null.
       */
      fieldReadable?: <T extends U>(
        params: PrismaFieldReadableParams<Types, T>,
      ) => PrismaMaybePromise<boolean | undefined>;

      /**
       * Lifecycle hook executed before an operation runs (e.g. validation, logging).
       */
      beforeExecute?: <T extends U>(
        params: PrismaBeforeExecuteParams<Types, T>,
      ) => PrismaMaybePromise<void>;

      /**
       * Lifecycle hook executed after an operation completes (e.g. audit logging, cache invalidation).
       * Returning a non-undefined value replaces the operation result.
       */
      afterExecute?: <T extends U>(
        params: PrismaAfterExecuteParams<Types, T>,
      ) => PrismaMaybePromise<unknown>;
    }

    export interface SchemaBuilderOptions<Types extends SchemaTypes> {
      pothosPrismaGenerator?: {
        /**
         * Auto-register common GraphQL scalars (BigInt, Date, DateTime, Bytes, Json, Decimal).
         * Defaults to true.
         */
        autoScalars?: boolean;
        /**
         * Global selection of models to include or exclude from generation.
         */
        use?: PrismaIncludeExclude<PrismaModelNames<Types>>;
        /**
         * Default options applied to all models.
         */
        all?: PrismaGeneratorModelOptions<Types, PrismaModelNames<Types>>;
        /**
         * Individual model overrides.
         */
        models?: {
          [U in PrismaModelNames<Types>]?: PrismaGeneratorModelOptions<
            Types,
            U
          >;
        };
      };
    }
  }
}
