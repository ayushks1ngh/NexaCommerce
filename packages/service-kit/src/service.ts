import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import swagger from "@fastify/swagger";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { Ajv } from "ajv";
import addFormatsModule from "ajv-formats";
import fastify, { LogController, type FastifyBaseLogger, type FastifyInstance, type FastifyRequest } from "fastify";
import type { JWTVerifyGetKey } from "jose";
import { Type } from "typebox";
import { auth0Keys, authenticator, requirePermission, requireService, type Caller } from "./auth.js";
import type { ServerConfig } from "./config.js";
import { describe, handleErrors, Problem, ProblemSchema } from "./problem.js";

// What every service does the same way: who is calling, how requests are checked,
// what errors look like, what is logged. A service adds its routes.

export type ServiceOptions = {
  issuer: string;
  audience: string;
  keys: JWTVerifyGetKey;
  logger?: FastifyBaseLogger | { level: string; stream?: { write(line: string): void } } | false;
};

type Definition = {
  title: string;
  description: string;
  /** Resolves when the service can do its work. */
  ready: () => Promise<unknown>;
  /** What other services must send to use routes under /internal/. Without it, nobody can. */
  serviceKey?: string;
  /** Routes that anyone may read. Everything else under /v1/ needs a token. */
  publicRoutes?: string[];
};

// A body must have the right types as sent. An address is always text, so there
// "20" may become 20. Neither drops unknown fields silently, as Fastify would.
const addFormats = addFormatsModule.default;
const bodyChecks = new Ajv({ allErrors: true });
const addressChecks = new Ajv({ allErrors: true, coerceTypes: true, useDefaults: true });
addFormats(bodyChecks);
addFormats(addressChecks);

/**
 * What anything that answers requests needs: request IDs, a log without contents,
 * errors in one format, health. `ready` resolves when the work can be done.
 */
export function createServer(options: Pick<ServiceOptions, "logger">, ready: () => Promise<unknown>) {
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

  app.setValidatorCompiler(({ schema, httpPart }) =>
    (httpPart === "body" ? bodyChecks : addressChecks).compile(schema as object),
  );
  handleErrors(app);

  app.addHook("onRequest", async (req, reply) => {
    reply.header("x-request-id", req.id);
    reply.header("cache-control", "no-store"); // a public route may allow more
    reply.header("x-content-type-options", "nosniff");
  });
  app.addHook("onResponse", async (req, reply) => {
    req.log.info(
      { method: req.method, route: req.routeOptions.url ?? "unknown", status: reply.statusCode, ms: Math.round(reply.elapsedTime) },
      "request",
    );
  });

  // For whatever runs the server, so no sign-in.
  app.get("/health/live", { schema: { hide: true } }, async () => ({ status: "ok" }));
  app.get("/health/ready", { schema: { hide: true } }, async (req) => {
    try {
      await ready();
    } catch (error) {
      req.log.error({ failure: describe(error) }, "database unavailable");
      throw new Problem(503, "NOT_READY", "The database can't be reached.");
    }
    return { status: "ok" };
  });
  return app;
}

export async function createService(options: ServiceOptions, definition: Definition) {
  const app = createServer(options, definition.ready);

  app.addSchema(ProblemSchema);
  await app.register(swagger, {
    refResolver: { buildLocalReference: (schema) => String(schema.$id) },
    openapi: {
      openapi: "3.1.0",
      info: { title: definition.title, version: "1.0.0", description: definition.description },
      components: { securitySchemes: {
        accessToken: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        ...(definition.serviceKey !== undefined && { serviceKey: { type: "http", scheme: "ServiceKey" } }),
      } },
    },
  });

  const authenticate = authenticator(options);
  const callers = new WeakMap<FastifyRequest, Caller>();
  const open = new Set(definition.publicRoutes);
  // Before the content is even read: strangers don't get that far. Closed unless
  // listed, so a new route can't be public by accident.
  app.addHook("onRequest", async (req) => {
    const route = req.routeOptions.url;
    if (route?.startsWith("/internal/")) requireService(req, definition.serviceKey);
    if (route?.startsWith("/v1/") && !(open.has(route) && req.method === "GET")) {
      callers.set(req, await authenticate(req));
    }
  });

  return {
    app,
    /** The caller, with `permission` if one is named. */
    caller(req: FastifyRequest, permission?: string): Caller {
      const caller = callers.get(req)!;
      if (permission) requirePermission(caller, permission);
      return caller;
    },
  };
}

/** The error responses of an operation, for its schema. */
export const problems = (...codes: number[]) =>
  Object.fromEntries(
    [...codes, 500, 503].sort().map((code) => [
      code,
      { description: "Problem", content: { "application/problem+json": { schema: Type.Ref("Problem#") } } },
    ]),
  );

/** The OpenAPI contract, built from the routes. */
export async function contractOf(app: FastifyInstance): Promise<Record<string, unknown>> {
  await app.ready();
  return JSON.parse(JSON.stringify(app.swagger()));
}

/** `npm run openapi`: write the contract that clients are built against. */
export async function writeContract(build: (options: ServiceOptions) => Promise<FastifyInstance>, file: URL) {
  const app = await build({ issuer: "", audience: "", keys: undefined as never });
  writeFileSync(file, `${JSON.stringify(await contractOf(app), null, 2)}\n`);
}

/** Start listening, and stop cleanly: finish what is in progress, then let go of the database. */
export async function run(
  config: ServerConfig,
  build: (options: ServiceOptions) => Promise<FastifyInstance>,
  close: () => Promise<unknown> = async () => {},
) {
  const app = await build({ ...config, keys: auth0Keys(config.issuer), logger: { level: config.logLevel } });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      setTimeout(() => process.exit(1), 10_000).unref();
      void app.close().then(close);
    });
  }
  await app.listen({ port: config.port, host: config.host });
  return app;
}
