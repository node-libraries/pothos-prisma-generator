import SchemaBuilder from "@pothos/core";
import PrismaNextPlugin from "@pothos/plugin-prisma-next";
import type { GraphQLSchema } from "graphql";
import type { Context as HonoContext } from "hono";
import { setCookie } from "hono/cookie";
import { SignJWT } from "jose";
import PothosPrismaGeneratorPlugin, {
  isOperation,
} from "pothos-prisma-generator";
import type { Contract } from "../prisma/contract.js";
import type { Context } from "./context.js";
import { db } from "./db/client.js";

// Secret key for JWT token signing and verification
const SECRET = process.env.SECRET ?? "development-secret-change-me";

// JWT token expiration time: 400 days in seconds
const TOKEN_MAX_AGE = 60 * 60 * 24 * 400;

// Cookie configuration shared across authentication operations
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/",
};

export interface PothosTypes {
  PrismaContract: Contract;
  Context: HonoContext<Context>;
}

/**
 * Initialize Pothos Schema Builder with plugins:
 * - PrismaNextPlugin: Integrates Prisma ORM 8 with Pothos
 * - PothosPrismaGeneratorPlugin: Automatically generates GraphQL schema from Prisma contract
 */
const builder = new SchemaBuilder<PothosTypes>({
  plugins: [PrismaNextPlugin, PothosPrismaGeneratorPlugin],
  prisma: {
    client: db,
  },
  pothosPrismaGenerator: {
    // Exclude junction tables from GraphQL schema generation
    use: { exclude: ["PostToCategory"] },
    // Global configuration applied to all models
    all: {
      // Maximum query depth to prevent deeply nested queries (DoS protection)
      depthLimit: () => 5,
      // Require authentication for all mutations
      executable: ({ operation, ctx }) => {
        if (isOperation("mutation", operation) && !ctx.get("user")) {
          return false;
        }
        return true;
      },
      // Exclude auto-managed timestamps from create/update inputs
      inputFields: () => ({
        exclude: ["createdAt", "updatedAt"],
      }),
    },
    // Model-specific configuration
    models: {
      Post: {
        // Automatically inject authorId from the authenticated user on create/update
        inputData: ({ ctx }) => {
          const user = ctx.get("user");
          if (!user) throw new Error("No permission");
          return { authorId: user.id };
        },
        // Row-level security filters
        where: ({ ctx, operation }) => {
          const user = ctx.get("user");
          if (isOperation("query", operation)) {
            return {
              OR: [
                { published: { eq: true } },
                ...(user ? [{ authorId: { eq: user.id } }] : []),
              ],
            };
          }
          if (isOperation("mutation", operation)) {
            return { authorId: { eq: user?.id ?? "" } };
          }
          return undefined;
        },
      },
    },
  },
});

/**
 * Authentication mutations
 * Provides sign-in, sign-out, and current user retrieval via HTTP-only JWT cookies
 */
builder.mutationType({
  fields: (t) => ({
    // Returns the currently authenticated user
    me: t.prismaField({
      type: "User",
      nullable: true,
      collection: (_root, _args, ctx) => {
        const user = ctx.get("user");
        if (!user) return null;
        return db.orm.public.User.where((u) => u.id.eq(user.id));
      },
    }),
    // Authenticates a user by email and sets a JWT cookie
    signIn: t.prismaField({
      args: { email: t.arg({ type: "String" }) },
      type: "User",
      nullable: true,
      collection: async (_root, { email }, ctx) => {
        const user = email
          ? await db.orm.public.User.where((u) => u.email.eq(email)).first()
          : null;
        if (!user) {
          setCookie(ctx, "auth-token", "", { ...COOKIE_OPTIONS, maxAge: 0 });
          return null;
        }
        const token = await new SignJWT({
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
          },
        })
          .setProtectedHeader({ alg: "HS256" })
          .sign(new TextEncoder().encode(SECRET));
        setCookie(ctx, "auth-token", token, {
          ...COOKIE_OPTIONS,
          maxAge: TOKEN_MAX_AGE,
        });
        return db.orm.public.User.where((u) => u.id.eq(user.id));
      },
    }),
    // Signs out the current user by clearing the authentication cookie
    signOut: t.field({
      args: {},
      type: "Boolean",
      nullable: true,
      resolve: async (_root, _args, ctx) => {
        setCookie(ctx, "auth-token", "", { ...COOKIE_OPTIONS, maxAge: 0 });
        return true;
      },
    }),
  }),
});

export const schema: GraphQLSchema = builder.toSchema({ sortSchema: false });
