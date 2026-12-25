import { randomUUID } from "node:crypto";
import swagger from "@fastify/swagger";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { Ajv } from "ajv";
import addFormatsModule from "ajv-formats";
import { sql } from "drizzle-orm";
import fastify, { LogController, type FastifyBaseLogger, type FastifyRequest } from "fastify";
import type { JWTVerifyGetKey } from "jose";
import { Type } from "typebox";
import { addAddress, changeAddress, getAddress, listAddresses, removeAddress } from "./addresses.js";
import { authenticator, requirePermission, type Caller } from "./auth.js";
import type { Db } from "./db/client.js";
import { describe, handleErrors, Problem } from "./problem.js";
import * as S from "./schemas.js";
import { changeProfile, changeStatus, currentUser, searchUsers } from "./users.js";

export type AppOptions = {
  db: Db;
  issuer: string;
  audience: string;
  keys: JWTVerifyGetKey;
  logger?: FastifyBaseLogger | { level: string; stream?: { write(line: string): void } } | false;
};

// A body must have the right types as sent. An address is always text, so there
// "20" may become 20. Neither drops unknown fields silently, as Fastify would.
const addFormats = addFormatsModule.default;
const bodyChecks = new Ajv({ allErrors: true });
const addressChecks = new Ajv({ allErrors: true, coerceTypes: true, useDefaults: true });
addFormats(bodyChecks);
addFormats(addressChecks);

export async function buildApp(options: AppOptions) {
  const { db } = options;
  const app = fastify({
    logger: options.logger ?? false,
    // The default request log has the full address, search text included.
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 16 * 1024,
    // One ID follows a request through every service. Only a harmless one is kept.
    genReqId: (req) => {
      const given = req.headers["x-request-id"];
      return typeof given === "string" && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    },
  }).withTypeProvider<TypeBoxTypeProvider>();

  app.setValidatorCompiler(({ schema, httpPart }) => (httpPart === "body" ? bodyChecks : addressChecks).compile(schema as object));
  handleErrors(app);

  app.addHook("onRequest", async (req, reply) => {
    reply.header("x-request-id", req.id);
    reply.header("cache-control", "no-store"); // personal data
    reply.header("x-content-type-options", "nosniff");
  });
  app.addHook("onResponse", async (req, reply) => {
    req.log.info(
      { method: req.method, route: req.routeOptions.url ?? "unknown", status: reply.statusCode, ms: Math.round(reply.elapsedTime) },
      "request",
    );
  });

  app.addSchema(S.Problem);
  await app.register(swagger, {
    refResolver: { buildLocalReference: (schema) => String(schema.$id) },
    openapi: {
      openapi: "3.1.0",
      info: { title: "NexaCommerce User Service", version: "1.0.0", description: "Profiles and addresses. Owner of the user database." },
      components: { securitySchemes: { accessToken: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
    },
  });

  // --- Health: for whatever runs the service, so no sign-in ---

  app.get("/health/live", { schema: { hide: true } }, async () => ({ status: "ok" }));
  app.get("/health/ready", { schema: { hide: true } }, async (req) => {
    try {
      await db.execute(sql`select 1`);
    } catch (error) {
      req.log.error({ failure: describe(error) }, "database unavailable");
      throw new Problem(503, "NOT_READY", "The database can't be reached.");
    }
    return { status: "ok" };
  });

  // --- Everything below needs a valid token and an account that isn't suspended ---

  const authenticate = authenticator(options);
  const callers = new WeakMap<FastifyRequest, Caller>();
  // Before the content is even read: strangers don't get that far.
  app.addHook("onRequest", async (req) => {
    if (req.routeOptions.url?.startsWith("/v1/")) callers.set(req, await authenticate(req));
  });
  const me = (req: FastifyRequest) => currentUser(db, callers.get(req)!);
  const admin = (req: FastifyRequest, permission: string) => {
    requirePermission(callers.get(req)!, permission);
    return me(req);
  };

  const problems = (...codes: number[]) =>
    Object.fromEntries(
      [401, 403, 500, 503, ...codes].sort().map((code) => [
        code,
        { description: "Problem", content: { "application/problem+json": { schema: Type.Ref("Problem#") } } },
      ]),
    );
  const about = (tag: string, summary: string) => ({ tags: [tag], summary, security: [{ accessToken: [] }] });

  app.get(
    "/v1/users/me",
    { schema: { ...about("Profile", "Your profile. Created on the first call."), response: { 200: S.Profile, ...problems() } } },
    async (req) => view(await me(req)),
  );
  app.patch(
    "/v1/users/me",
    {
      schema: { ...about("Profile", "Change your profile"), body: S.ProfileChanges, response: { 200: S.Profile, ...problems(400, 422) } },
    },
    async (req) => view(await changeProfile(db, (await me(req)).id, req.body)),
  );

  app.get(
    "/v1/users/me/addresses",
    {
      schema: { ...about("Addresses", "Your addresses, the default first"), response: { 200: S.AddressList, ...problems() } },
    },
    async (req) => ({ items: (await listAddresses(db, (await me(req)).id)).map(view) }),
  );
  app.post(
    "/v1/users/me/addresses",
    {
      schema: {
        ...about("Addresses", "Add an address. The first one becomes the default."),
        body: S.NewAddress,
        response: { 201: S.Address, ...problems(400, 409, 422) },
      },
    },
    async (req, reply) => {
      const address = await addAddress(db, (await me(req)).id, req.body);
      return reply.code(201).header("location", `/v1/users/me/addresses/${address.id}`).send(view(address));
    },
  );
  app.get(
    "/v1/users/me/addresses/:addressId",
    {
      schema: { ...about("Addresses", "One of your addresses"), params: S.AddressId, response: { 200: S.Address, ...problems(400, 404) } },
    },
    async (req) => view(await getAddress(db, (await me(req)).id, req.params.addressId)),
  );
  app.patch(
    "/v1/users/me/addresses/:addressId",
    {
      schema: {
        ...about("Addresses", "Change some fields of an address"),
        params: S.AddressId,
        body: S.AddressChanges,
        response: { 200: S.Address, ...problems(400, 404, 422) },
      },
    },
    async (req) => view(await changeAddress(db, (await me(req)).id, req.params.addressId, req.body)),
  );
  app.delete(
    "/v1/users/me/addresses/:addressId",
    {
      schema: {
        ...about("Addresses", "Delete an address. The newest one left becomes the default if needed."),
        params: S.AddressId,
        response: { 204: Type.Null(), ...problems(400, 404) },
      },
    },
    async (req, reply) => {
      await removeAddress(db, (await me(req)).id, req.params.addressId);
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/v1/admin/users",
    {
      schema: {
        ...about("Administration", "Find users, newest first. Needs `users:read`."),
        querystring: S.UserSearch,
        response: { 200: S.UserPage, ...problems(400) },
      },
    },
    async (req) => {
      await admin(req, "users:read");
      const { q, cursor, limit = 20 } = req.query;
      const { items, page } = await searchUsers(db, { limit, ...(q && { q }), ...(cursor && { cursor }) });
      return { items: items.map(view), page };
    },
  );
  app.patch(
    "/v1/admin/users/:userId/status",
    {
      schema: {
        ...about("Administration", "Suspend or restore a user here. Doesn't touch Auth0. Needs `users:write`."),
        params: S.UserId,
        body: S.StatusChange,
        response: { 200: S.UserSummary, ...problems(400, 404, 409, 422) },
      },
    },
    async (req) => view(await changeStatus(db, await admin(req, "users:write"), req.params.userId, req.body)),
  );

  return app;
}

/** Times as text. The response schema then drops every field it doesn't name. */
function view<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
