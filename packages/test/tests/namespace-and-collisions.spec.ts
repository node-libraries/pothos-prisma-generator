import SchemaBuilder from "@pothos/core";
import PrismaNextPlugin from "@pothos/plugin-prisma-next";
import {
  GraphQLEnumType,
  GraphQLInputObjectType,
  GraphQLList,
  printSchema,
} from "graphql";
import PothosPrismaGeneratorPlugin, {
  PrismaGenerator,
} from "pothos-prisma-generator";
import { describe, expect, it } from "vitest";

function buildFullSchema(contract: unknown, orm: Record<string, unknown> = {}) {
  const builder = new SchemaBuilder({
    plugins: [PrismaNextPlugin, PothosPrismaGeneratorPlugin],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prisma: { client: { context: { contract }, orm } } as any,
  });
  return { builder, schema: builder.toSchema() };
}

describe("Multi-namespace models and GraphQL name collision handling", () => {
  it("aligns multi-namespace model keys with @pothos/plugin-prisma-next for non-colliding models", () => {
    const contract = {
      domain: {
        namespaces: {
          alpha: {
            models: {
              AlphaItem: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
                storage: {
                  namespaceId: "alpha",
                  table: "alpha_items",
                  fields: { id: { column: "id" } },
                },
              },
            },
          },
          beta: {
            models: {
              BetaItem: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
                storage: {
                  namespaceId: "beta",
                  table: "beta_items",
                  fields: { id: { column: "id" } },
                },
              },
            },
          },
        },
      },
      storage: {
        namespaces: {
          alpha: {
            entries: {
              table: {
                alpha_items: {
                  columns: { id: { nullable: false } },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
          beta: {
            entries: {
              table: {
                beta_items: {
                  columns: { id: { nullable: false } },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
        },
      },
    };

    const { schema } = buildFullSchema(contract);
    const sdl = printSchema(schema);

    expect(sdl).toContain("type AlphaItem");
    expect(sdl).toContain("type BetaItem");
    expect(sdl).toContain("findManyAlphaItem(");
    expect(sdl).toContain("findManyBetaItem(");
  });

  it("disambiguates same-named models across namespaces (types, inputs, aggregates, operations)", () => {
    const contract = {
      domain: {
        namespaces: {
          alpha: {
            enum: {
              Status: { members: [{ name: "ALPHA_ONLY" }] },
            },
            models: {
              Item: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "alpha",
                    },
                  },
                },
                storage: {
                  namespaceId: "alpha",
                  table: "items",
                  fields: {
                    id: { column: "id" },
                    status: { column: "status" },
                  },
                },
              },
            },
          },
          beta: {
            enum: {
              Status: { members: [{ name: "BETA_ONLY" }] },
            },
            models: {
              Item: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "beta",
                    },
                  },
                },
                storage: {
                  namespaceId: "beta",
                  table: "items",
                  fields: {
                    id: { column: "id" },
                    status: { column: "status" },
                  },
                },
              },
            },
          },
        },
      },
      storage: {
        namespaces: {
          alpha: {
            entries: {
              table: {
                items: {
                  columns: {
                    id: { nullable: false },
                    status: { nullable: false },
                  },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
          beta: {
            entries: {
              table: {
                items: {
                  columns: {
                    id: { nullable: false },
                    status: { nullable: false },
                  },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
        },
      },
    };

    const { schema } = buildFullSchema(contract);
    const sdl = printSchema(schema);

    expect(sdl).toContain("type alpha_Item");
    expect(sdl).toContain("type beta_Item");
    expect(sdl).toContain("enum alpha_Status");
    expect(sdl).toContain("enum beta_Status");
    expect(sdl).toContain("input alpha_ItemWhere");
    expect(sdl).toContain("input beta_ItemWhere");
    expect(sdl).toContain("type alpha_ItemAggregate");
    expect(sdl).toContain("type beta_ItemAggregate");
    expect(sdl).toContain("findManyalpha_Item(");
    expect(sdl).toContain("findManybeta_Item(");
    expect(sdl).toContain("createOnealpha_Item(");
    expect(sdl).toContain("createOnebeta_Item(");
  });

  it("does not overwrite a user-defined OrderBy enum with the built-in OrderBy sort enum", () => {
    const contract = {
      domain: {
        namespaces: {
          public: {
            enum: {
              OrderBy: {
                members: [{ name: "NEWEST" }, { name: "POPULAR" }],
              },
            },
            models: {
              Post: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  defaultSort: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "OrderBy",
                      namespaceId: "public",
                    },
                  },
                },
                storage: {
                  namespaceId: "public",
                  table: "posts",
                  fields: {
                    id: { column: "id" },
                    defaultSort: { column: "defaultSort" },
                  },
                },
              },
            },
          },
        },
      },
      storage: {
        namespaces: {
          public: {
            entries: {
              table: {
                posts: {
                  columns: {
                    id: { nullable: false },
                    defaultSort: { nullable: false },
                  },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
        },
      },
    };

    const { schema } = buildFullSchema(contract);

    const sortEnum = schema.getType("OrderBy");
    const userEnum = schema.getType("public_OrderBy");
    expect(sortEnum).toBeInstanceOf(GraphQLEnumType);
    expect(userEnum).toBeInstanceOf(GraphQLEnumType);
    expect(
      (sortEnum as GraphQLEnumType).getValues().map((v) => v.name),
    ).toEqual(["Asc", "Desc"]);
    expect(
      (userEnum as GraphQLEnumType).getValues().map((v) => v.name),
    ).toEqual(["NEWEST", "POPULAR"]);

    const sdl = printSchema(schema);
    expect(sdl).toContain("defaultSort: public_OrderBy!");
  });

  it("avoids collision between Status[] and enum ArrayStatus input operators regardless of field order", () => {
    const build = (arrayFirst: boolean) => {
      const fields = arrayFirst
        ? {
            id: {
              nullable: false,
              type: { codecId: "pg/text@1", kind: "scalar" },
            },
            statuses: {
              nullable: false,
              many: { elementNullable: false },
              type: { codecId: "pg/text@1", kind: "scalar" },
              valueSet: {
                entityKind: "enum",
                entityName: "Status",
                namespaceId: "public",
              },
            },
            arrayStatus: {
              nullable: false,
              type: { codecId: "pg/text@1", kind: "scalar" },
              valueSet: {
                entityKind: "enum",
                entityName: "ArrayStatus",
                namespaceId: "public",
              },
            },
          }
        : {
            id: {
              nullable: false,
              type: { codecId: "pg/text@1", kind: "scalar" },
            },
            arrayStatus: {
              nullable: false,
              type: { codecId: "pg/text@1", kind: "scalar" },
              valueSet: {
                entityKind: "enum",
                entityName: "ArrayStatus",
                namespaceId: "public",
              },
            },
            statuses: {
              nullable: false,
              many: { elementNullable: false },
              type: { codecId: "pg/text@1", kind: "scalar" },
              valueSet: {
                entityKind: "enum",
                entityName: "Status",
                namespaceId: "public",
              },
            },
          };

      const contract = {
        domain: {
          namespaces: {
            public: {
              enum: {
                Status: { members: [{ name: "OPEN" }] },
                ArrayStatus: { members: [{ name: "BATCH" }] },
              },
              models: {
                Task: {
                  fields,
                  storage: {
                    namespaceId: "public",
                    table: "tasks",
                    fields: {
                      id: { column: "id" },
                      statuses: { column: "statuses" },
                      arrayStatus: { column: "arrayStatus" },
                    },
                  },
                },
              },
            },
          },
        },
        storage: {
          namespaces: {
            public: {
              entries: {
                table: {
                  tasks: {
                    columns: {
                      id: { nullable: false },
                      statuses: { nullable: false },
                      arrayStatus: { nullable: false },
                    },
                    primaryKey: { columns: ["id"] },
                  },
                },
              },
            },
          },
        },
      };

      const { schema } = buildFullSchema(contract);
      const taskWhere = schema.getType("TaskWhere") as GraphQLInputObjectType;
      const whereFields = taskWhere.getFields();

      const statusesOp = whereFields.statuses!.type as GraphQLInputObjectType;
      const arrayStatusOp = whereFields.arrayStatus!
        .type as GraphQLInputObjectType;

      expect(statusesOp.name).toBe("List_StatusInputOperator");
      expect(arrayStatusOp.name).toBe("ArrayStatusInputOperator");
      expect(statusesOp.getFields().eq!.type).toBeInstanceOf(GraphQLList);
      expect(statusesOp.getFields().in).toBeUndefined();
      expect(arrayStatusOp.getFields().eq!.type).toBeInstanceOf(
        GraphQLEnumType,
      );
      expect(arrayStatusOp.getFields().in).toBeDefined();
    };

    build(true);
    build(false);
  });

  it("avoids relation input type collisions when relations share Set/Create suffixes", () => {
    const contract = {
      domain: {
        namespaces: {
          public: {
            models: {
              Parent: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
                relations: {
                  foo: {
                    cardinality: "1:N",
                    nullable: false,
                    on: { localFields: ["id"], targetFields: ["parentId"] },
                    to: { model: "Child", namespace: "public" },
                  },
                  fooSet: {
                    cardinality: "1:N",
                    nullable: false,
                    on: { localFields: ["id"], targetFields: ["parentSetId"] },
                    to: { model: "Child", namespace: "public" },
                  },
                  fooCreate: {
                    cardinality: "1:N",
                    nullable: false,
                    on: {
                      localFields: ["id"],
                      targetFields: ["parentCreateId"],
                    },
                    to: { model: "Child", namespace: "public" },
                  },
                },
                storage: {
                  namespaceId: "public",
                  table: "parents",
                  fields: { id: { column: "id" } },
                },
              },
              Child: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  parentId: {
                    nullable: true,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  parentSetId: {
                    nullable: true,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                  parentCreateId: {
                    nullable: true,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
                storage: {
                  namespaceId: "public",
                  table: "children",
                  fields: {
                    id: { column: "id" },
                    parentId: { column: "parentId" },
                    parentSetId: { column: "parentSetId" },
                    parentCreateId: { column: "parentCreateId" },
                  },
                },
              },
            },
          },
        },
      },
      storage: {
        namespaces: {
          public: {
            entries: {
              table: {
                parents: {
                  columns: { id: { nullable: false } },
                  primaryKey: { columns: ["id"] },
                },
                children: {
                  columns: {
                    id: { nullable: false },
                    parentId: { nullable: true },
                    parentSetId: { nullable: true },
                    parentCreateId: { nullable: true },
                  },
                  primaryKey: { columns: ["id"] },
                },
              },
            },
          },
        },
      },
    };

    const { schema } = buildFullSchema(contract);
    const parentCreate = schema.getType(
      "ParentCreate",
    ) as GraphQLInputObjectType;
    const fields = parentCreate.getFields();

    const fooType = fields.foo!.type as GraphQLInputObjectType;
    const fooSetType = fields.fooSet!.type as GraphQLInputObjectType;
    const fooCreateType = fields.fooCreate!.type as GraphQLInputObjectType;

    // Each relation input must expose relation operations (set/connect/create),
    // not be shadowed by another relation's row selector or create input type.
    expect(new Set([fooType.name, fooSetType.name, fooCreateType.name]).size).toBe(3);
    expect(fooType.getFields().connect).toBeDefined();
    expect(fooSetType.getFields().connect).toBeDefined();
    expect(fooCreateType.getFields().connect).toBeDefined();
  });

  it("does not fall back to another namespace's bare model collection in multi-namespace contracts", () => {
    const contract = {
      domain: {
        namespaces: {
          alpha: {
            models: {
              Item: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
              },
            },
          },
          beta: {
            models: {
              Item: {
                fields: {
                  id: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                  },
                },
              },
            },
          },
        },
      },
    };

    const alphaCollection = { tag: "alpha.Item" };
    const wrongBareCollection = { tag: "bare.Item" };

    const builder = new SchemaBuilder({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      prisma: {
        client: {
          context: { contract },
          orm: {
            alpha: { Item: alphaCollection },
            Item: wrongBareCollection,
          },
        },
      } as any,
    });
    const generator = new PrismaGenerator(builder);
    generator.getModels();

    expect(generator.getCollection({}, "alpha.Item")).toBe(alphaCollection);
    expect(() => generator.getCollection({}, "beta.Item")).toThrow(
      "Prisma ORM collection not found for beta.Item",
    );
  });
});
