import "dotenv/config";
import { graphqlServer } from "@hono/graphql-server";
import { serve } from "@hono/node-server";
import { explorer } from "apollo-explorer/html";
import { generate } from "graphql-auto-query";
import { type Context as HonoContext, Hono } from "hono";
import { contextStorage, getContext } from "hono/context-storage";
import { getCookie } from "hono/cookie";
import { jwtVerify } from "jose";
import { schema } from "./builder.js";
import type { AuthUser, Context } from "./context.js";

// Secret key for JWT verification
const SECRET = process.env.SECRET ?? "development-secret-change-me";

// Cookie name for authentication token
const AUTH_TOKEN_COOKIE = "auth-token";

// Apollo Explorer introspection interval (10 seconds)
const INTROSPECTION_INTERVAL = 10000;

// Sample query generation depth
const QUERY_GENERATION_DEPTH = 1;

// Server port
const PORT = Number(process.env.PORT ?? 3000);

/**
 * Middleware to extract and verify JWT token from cookies
 * Sets the authenticated user in the request context
 */
const authMiddleware = async (
  c: HonoContext<Context>,
  next: () => Promise<void>,
) => {
  const cookies = getCookie(c);
  const token = cookies[AUTH_TOKEN_COOKIE] ?? "";

  const user = await jwtVerify(token, new TextEncoder().encode(SECRET))
    .then((data) => data.payload.user as AuthUser)
    .catch(() => undefined);

  const context = getContext<Context>();
  context.set("user", user);

  return next();
};

const app = new Hono<Context>();

app.use(contextStorage());

/**
 * Apollo Explorer endpoint
 * Provides an interactive GraphQL IDE for testing queries and mutations
 */
app.get("/", (c) => {
  return c.html(
    explorer({
      initialState: {
        document: generate(schema, QUERY_GENERATION_DEPTH),
      },
      endpointUrl: "/",
      introspectionInterval: INTROSPECTION_INTERVAL,
    }),
  );
});

/**
 * GraphQL endpoint
 */
app.post("/", authMiddleware, (c, next) => {
  return graphqlServer({
    schema,
  })(c, next);
});

serve({ fetch: app.fetch, port: PORT });

console.log(`Server running at http://localhost:${PORT}`);
