import SchemaBuilder from "@pothos/core";
import { GraphQLEnumType } from "graphql";
import { PrismaGenerator } from "pothos-prisma-generator";
import { describe, expect, it } from "vitest";

const GRAPHQL_NAME_PATTERN = /^[_A-Za-z][_0-9A-Za-z]*$/;

function createGeneratorWithContract(contract: unknown) {
  const builder = new SchemaBuilder({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prisma: { context: { contract } } as any,
  });
  // Ensure schema has a root Query type so builder.toSchema() can materialize enums
  builder.queryType({
    fields: (t) => ({
      _ok: t.boolean({ resolve: () => true }),
    }),
  });
  const generator = new PrismaGenerator(builder);
  return { builder, generator };
}

function getRegisteredEnumValues(
  builder: InstanceType<typeof SchemaBuilder>,
  enumTypeName: string,
): string[] | undefined {
  const schema = builder.toSchema();
  const type = schema.getType(enumTypeName);
  if (!(type instanceof GraphQLEnumType)) return undefined;
  return type.getValues().map((v) => v.name);
}

describe("Namespace-qualified contract enums (Issue #4)", () => {
  it("preserves both enums with distinct GraphQL-safe names when namespaces define same-named enums", () => {
    const contract = {
      domain: {
        namespaces: {
          alpha: {
            enum: {
              Status: {
                members: [{ name: "ALPHA_ONLY" }],
              },
            },
            models: {
              AlphaItem: {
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
                  statuses: {
                    nullable: false,
                    many: { elementNullable: false },
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "alpha",
                    },
                  },
                },
              },
            },
          },
          beta: {
            enum: {
              Status: {
                members: [{ name: "BETA_ONLY" }],
              },
            },
            models: {
              BetaItem: {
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
              },
            },
          },
        },
      },
    };

    const { builder, generator } = createGeneratorWithContract(contract);
    const models = generator.getModels();

    const alphaField = models["alpha.AlphaItem"]?.fields.find(
      (f) => f.name === "status",
    );
    const alphaListField = models["alpha.AlphaItem"]?.fields.find(
      (f) => f.name === "statuses",
    );
    const betaField = models["beta.BetaItem"]?.fields.find(
      (f) => f.name === "status",
    );

    expect(alphaField).toMatchObject({
      enumName: "Status",
      enumNamespace: "alpha",
    });
    expect(betaField).toMatchObject({
      enumName: "Status",
      enumNamespace: "beta",
    });

    const alphaDataType = generator.getDataType(alphaField!);
    const alphaListDataType = generator.getDataType(alphaListField!);
    const betaDataType = generator.getDataType(betaField!);

    expect(alphaDataType).toBe("alpha_Status");
    expect(alphaListDataType).toEqual(["alpha_Status"]);
    expect(betaDataType).toBe("beta_Status");
    expect(alphaDataType).not.toBe(betaDataType);

    expect(typeof alphaDataType === "string" && GRAPHQL_NAME_PATTERN.test(alphaDataType)).toBe(true);
    expect(typeof betaDataType === "string" && GRAPHQL_NAME_PATTERN.test(betaDataType)).toBe(true);

    // Ensure generated input types (where/create) also resolve distinct enum types without collision
    generator.getInputWhere("alpha.AlphaItem");
    generator.getInputWhere("beta.BetaItem");
    generator.getInputCreate("alpha.AlphaItem");
    generator.getInputCreate("beta.BetaItem");

    expect(getRegisteredEnumValues(builder, "alpha_Status")).toEqual([
      "ALPHA_ONLY",
    ]);
    expect(getRegisteredEnumValues(builder, "beta_Status")).toEqual([
      "BETA_ONLY",
    ]);
    expect(getRegisteredEnumValues(builder, "Status")).toBeUndefined();
  });

  it("preserves bare enum names when enum names do not collide across namespaces", () => {
    const contract = {
      domain: {
        namespaces: {
          alpha: {
            enum: {
              AlphaStatus: {
                members: [{ name: "ALPHA_ONLY" }],
              },
            },
            models: {
              AlphaItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "AlphaStatus",
                      namespaceId: "alpha",
                    },
                  },
                },
              },
            },
          },
          beta: {
            enum: {
              BetaStatus: {
                members: [{ name: "BETA_ONLY" }],
              },
            },
            models: {
              BetaItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "BetaStatus",
                      namespaceId: "beta",
                    },
                  },
                },
              },
            },
          },
        },
      },
    };

    const { builder, generator } = createGeneratorWithContract(contract);
    const models = generator.getModels();

    const alphaField = models["alpha.AlphaItem"]?.fields.find(
      (f) => f.name === "status",
    );
    const betaField = models["beta.BetaItem"]?.fields.find(
      (f) => f.name === "status",
    );

    expect(generator.getDataType(alphaField!)).toBe("AlphaStatus");
    expect(generator.getDataType(betaField!)).toBe("BetaStatus");

    expect(getRegisteredEnumValues(builder, "AlphaStatus")).toEqual([
      "ALPHA_ONLY",
    ]);
    expect(getRegisteredEnumValues(builder, "BetaStatus")).toEqual([
      "BETA_ONLY",
    ]);
  });

  it("sanitizes unsafe namespace names, resolves secondary collisions deterministically, and supports cross-namespace refs", () => {
    const buildContract = (reverseOrder: boolean) => {
      const entries: [string, unknown][] = [
        [
          "a-b",
          {
            enum: { Status: { members: [{ name: "DASH" }] } },
            models: {
              DashItem: {
                fields: {
                  ownStatus: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                    },
                  },
                  crossStatus: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "a_b",
                    },
                  },
                },
              },
            },
          },
        ],
        [
          "a_b",
          {
            enum: { Status: { members: [{ name: "UNDERSCORE" }] } },
            models: {
              UnderscoreItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "a_b",
                    },
                  },
                },
              },
            },
          },
        ],
        [
          "123",
          {
            enum: { Status: { members: [{ name: "NUMERIC_NS" }] } },
            models: {
              NumericItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "123",
                    },
                  },
                },
              },
            },
          },
        ],
        [
          "__internal",
          {
            enum: { Status: { members: [{ name: "INTERNAL_NS" }] } },
            models: {
              InternalItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "Status",
                      namespaceId: "__internal",
                    },
                  },
                },
              },
            },
          },
        ],
        [
          "gamma",
          {
            enum: { a_b_Status: { members: [{ name: "PREEXISTING_BARE" }] } },
            models: {
              GammaItem: {
                fields: {
                  status: {
                    nullable: false,
                    type: { codecId: "pg/text@1", kind: "scalar" },
                    valueSet: {
                      entityKind: "enum",
                      entityName: "a_b_Status",
                      namespaceId: "gamma",
                    },
                  },
                },
              },
            },
          },
        ],
      ];

      if (reverseOrder) {
        entries.reverse();
      }

      return {
        domain: {
          namespaces: Object.fromEntries(entries),
        },
      };
    };

    const run = (reverseOrder: boolean) => {
      const { builder, generator } = createGeneratorWithContract(
        buildContract(reverseOrder),
      );
      const models = generator.getModels();
      const dashOwn = generator.getDataType(
        models["a-b.DashItem"]!.fields.find((f) => f.name === "ownStatus")!,
      ) as string;
      const dashCross = generator.getDataType(
        models["a-b.DashItem"]!.fields.find((f) => f.name === "crossStatus")!,
      ) as string;
      const underscore = generator.getDataType(
        models["a_b.UnderscoreItem"]!.fields.find((f) => f.name === "status")!,
      ) as string;
      const numeric = generator.getDataType(
        models["123.NumericItem"]!.fields.find((f) => f.name === "status")!,
      ) as string;
      const internal = generator.getDataType(
        models["__internal.InternalItem"]!.fields.find(
          (f) => f.name === "status",
        )!,
      ) as string;
      const gamma = generator.getDataType(
        models["gamma.GammaItem"]!.fields.find((f) => f.name === "status")!,
      ) as string;

      const allNames = [dashOwn, underscore, numeric, internal, gamma];
      for (const name of allNames) {
        expect(GRAPHQL_NAME_PATTERN.test(name)).toBe(true);
        expect(name.startsWith("__")).toBe(false);
      }
      expect(new Set(allNames).size).toBe(allNames.length);

      expect(gamma).toBe("a_b_Status");
      expect(dashCross).toBe(underscore);
      expect(getRegisteredEnumValues(builder, gamma)).toEqual([
        "PREEXISTING_BARE",
      ]);
      expect(getRegisteredEnumValues(builder, dashOwn)).toEqual(["DASH"]);
      expect(getRegisteredEnumValues(builder, underscore)).toEqual([
        "UNDERSCORE",
      ]);
      expect(getRegisteredEnumValues(builder, numeric)).toEqual(["NUMERIC_NS"]);
      expect(getRegisteredEnumValues(builder, internal)).toEqual([
        "INTERNAL_NS",
      ]);

      return { dashOwn, dashCross, underscore, numeric, internal, gamma };
    };

    const forward = run(false);
    const reversed = run(true);
    expect(reversed).toEqual(forward);
  });
});
