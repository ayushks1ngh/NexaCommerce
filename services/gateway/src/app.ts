import { BlockList, isIPv4 } from "node:net";
import rateLimit, { type RateLimitOptions } from "@fastify/rate-limit";
import { authenticator, createServer, describe, Problem, type ServiceOptions } from "@nexacommerce/service-kit";
import type { FastifyReply, FastifyRequest } from "fastify";
import { routes, type Route } from "./contract.js";
import type { ServiceName } from "./services.js";

// The one public address of our API (ADR-012). It knows which service a request is
// for, whether it needs a sign-in, and how much is too much. It doesn't know what a
// request means: who may do what is decided by the service, which checks the token
// again.

export type Limits = {
  /** For each address, and for each signed-in person. */
  perMinute: number;
  /** Addresses or networks of our own web server: many people share them. */
  unlimited: string[];
  timeoutMs: number;
  /** For requests that take a service longer. */
  slowTimeoutMs: number;
};

// Everything else stays outside, such as cookies and what others say about the caller.
const REQUEST_HEADERS = ["accept", "content-type", "if-match", "if-none-match", "idempotency-key"];
const RESPONSE_HEADERS = ["cache-control", "content-type", "etag", "retry-after", "www-authenticate"];

/** Placing an order asks several services in turn. */
const SLOW = new Set(["POST /api/v1/orders"]);

export async function buildApp({ services, limits, ...options }: ServiceOptions & { services: Record<ServiceName, string>; limits: Limits }) {
  // Ready even if a service is away: the others can still be reached.
  const app = createServer(options, async () => {});
  const authenticate = authenticator(options);

  // Passed on as it came. The service reads it, and says what is wrong with it.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  // Counted in memory, so each copy of the gateway counts for itself.
  await app.register(rateLimit, { global: false });
  const limiter = (more: RateLimitOptions) => {
    const count = app.createRateLimit({ max: limits.perMinute, timeWindow: 60_000, ...more });
    return async (req: FastifyRequest, reply: FastifyReply) => {
      const result = await count(req);
      if (result.isAllowed || !result.isExceeded) return;
      reply.header("retry-after", result.ttlInSeconds);
      throw new Problem(429, "TOO_MANY_REQUESTS", "Too many requests. Please try again in a moment.");
    };
  };
  const ours = network(limits.unlimited);
  const limitAddress = limiter({ allowList: (req) => req.url.startsWith("/health/") || ours(req.ip) });
  const people = new WeakMap<FastifyRequest, string>();
  const limitPerson = limiter({ keyGenerator: (req) => people.get(req)! });

  // Before anything else, so that guessing tokens or addresses is limited too.
  app.addHook("onRequest", limitAddress);

  for (const route of routes()) {
    app.route({
      method: route.method,
      url: route.path.replace(/\{(\w+)\}/g, ":$1"),
      exposeHeadRoute: false,
      onRequest: async (req, reply) => {
        if (!route.signIn) return;
        people.set(req, (await authenticate(req)).subject);
        await limitPerson(req, reply);
      },
      handler: (req, reply) =>
        passOn(req, reply, route, services[route.service], SLOW.has(`${route.method} ${route.path}`) ? limits.slowTimeoutMs : limits.timeoutMs),
    });
  }
  return app;
}

async function passOn(req: FastifyRequest, reply: FastifyReply, route: Route, origin: string, timeoutMs: number) {
  const url = origin + serviceAddress(req, route);
  const headers = pick(req.headers, REQUEST_HEADERS);
  headers["x-request-id"] = req.id;
  // Only one we have checked, and only where it has a use.
  if (route.signIn) headers.authorization = req.headers.authorization!;

  const late = AbortSignal.timeout(timeoutMs);
  const left = new AbortController();
  reply.raw.once("close", () => left.abort());
  let response: Response;
  let body: Buffer;
  try {
    // Never repeated: whether that is safe is for the caller to know.
    response = await fetch(url, {
      method: route.method,
      headers,
      ...(Buffer.isBuffer(req.body) && { body: new Uint8Array(req.body) }),
      redirect: "manual",
      signal: AbortSignal.any([late, left.signal]),
    });
    // Read to the end first, so that half an answer never looks like a whole one.
    body = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    req.log.warn({ service: route.service, late: late.aborted, left: left.signal.aborted, failure: describe(error) }, "service didn't answer");
    // The caller can't tell whether a change was made, only that nobody said so.
    if (late.aborted) throw new Problem(504, "SERVICE_TIMEOUT", "This took too long. Please try again in a moment.");
    throw new Problem(502, "SERVICE_UNAVAILABLE", "This can't be reached right now. Please try again in a moment.");
  }

  reply.code(response.status).headers(pick(Object.fromEntries(response.headers), RESPONSE_HEADERS));
  const location = response.headers.get("location");
  if (location?.startsWith("/v1/")) reply.header("location", `/api${location}`);
  return reply.send(body.length > 0 ? body : undefined);
}

/**
 * The address for the service, put together again from the route and what was in its
 * places. The text of the request isn't used as it is: "..", "\" and the like could
 * mean another route to the next reader.
 */
function serviceAddress(req: FastifyRequest, { path }: Route): string {
  const values = req.params as Record<string, string>;
  const address = path.replace(/^\/api/, "").replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = values[name]!;
    if (["", ".", ".."].includes(value)) throw new Problem(404, "NOT_FOUND", "There is nothing at this address.");
    return encodeURIComponent(value);
  });
  const query = req.raw.url!.indexOf("?");
  return query < 0 ? address : address + req.raw.url!.slice(query);
}

function pick(headers: Record<string, unknown>, names: string[]): Record<string, string> {
  return Object.fromEntries(names.flatMap((name) => (typeof headers[name] === "string" ? [[name, headers[name]]] : [])));
}

function network(addresses: string[]) {
  const list = new BlockList();
  for (const text of addresses) {
    const [address, bits] = text.split("/") as [string, string?];
    const family = isIPv4(address) ? "ipv4" : "ipv6";
    list.addSubnet(address, Number(bits ?? (family === "ipv4" ? 32 : 128)), family);
  }
  return (ip: string) => list.check(ip, isIPv4(ip) ? "ipv4" : "ipv6");
}
