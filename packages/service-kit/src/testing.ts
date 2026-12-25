import { generateKeyPairSync, randomUUID, type KeyObject } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance, InjectOptions } from "fastify";
import { SignJWT } from "jose";
import postgres from "postgres";
import { auth0Keys } from "./auth.js";
import { runMigrations } from "./database.js";
import type { ServiceOptions } from "./service.js";

// For the services' tests only. They use the real PostgreSQL from
// infrastructure/local, through the same restricted account as the service:
// constraints, locks and permissions are part of what is being tested.

export const AUDIENCE = "https://api.nexacommerce.example";
export const EMAIL = "https://nexacommerce.example/email";

export function testDatabase(service: string) {
  const at = (account: string) =>
    `postgres://${service}_${account}:local-only@127.0.0.1:${process.env.POSTGRES_PORT ?? 55440}/${service}_service_test`;
  return { app: at("app"), owner: at("owner") };
}

/** Empty the test database, then build it from the migrations. */
export async function resetDatabase(service: string, migrations: string) {
  const url = testDatabase(service).owner;
  const owner = postgres(url, { max: 1, onnotice: () => {}, connect_timeout: 5 });
  try {
    const tables = await owner`select tablename from pg_tables where schemaname = 'public'`;
    for (const { tablename } of tables) await owner`drop table ${owner(tablename)} cascade`;
    await owner`drop schema if exists drizzle cascade`;
  } catch (error) {
    throw new Error("No test database. Start it with: docker compose -f infrastructure/local/compose.yaml up -d --wait", {
      cause: error,
    });
  } finally {
    await owner.end();
  }
  await runMigrations(url, migrations);
}

const newKey = (kid: string) => ({ kid, ...generateKeyPairSync("rsa", { modulusLength: 2048 }) });

type TokenOptions = {
  alg?: string;
  claims?: Record<string, unknown>;
  expires?: number;
  key?: { kid: string; privateKey: KeyObject };
};

/** A service, and a stand-in for Auth0 that signs tokens for it. */
export async function startTestService(buildApp: (options: ServiceOptions) => Promise<FastifyInstance>) {
  const key = newKey("k1");
  const provider = { down: false, downloads: 0, keys: [key] };
  const server = createServer((_, res) => {
    provider.downloads++;
    if (provider.down) return res.writeHead(500).end();
    const keys = provider.keys.map((k) => ({ ...k.publicKey.export({ format: "jwk" }), kid: k.kid, use: "sig" }));
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  const log: string[] = [];
  /** Another copy of the service, with an empty key cache. */
  const build = async () => {
    const app = await buildApp({
      issuer,
      audience: AUDIENCE,
      keys: auth0Keys(issuer),
      logger: { level: "info", stream: { write: (l) => void log.push(l) } },
    });
    await app.ready();
    return app;
  };
  const app = await build();

  const token = (sub: string, { alg = "RS256", claims = {}, expires = 600, key: signer = key }: TokenOptions = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: issuer, aud: AUDIENCE, sub, iat: now, exp: now + expires, ...claims })
      .setProtectedHeader({ alg, kid: signer.kid })
      .sign(signer.privateKey);
  };

  const caller = (bearer?: string) => async (method: InjectOptions["method"], url: string, body?: object, headers = {}) => {
    const res = await app.inject({
      method: method!,
      url,
      headers: { ...headers, ...(bearer && { authorization: `Bearer ${bearer}` }) },
      ...(body && { payload: body }),
    });
    return { status: res.statusCode, headers: res.headers, body: res.body ? res.json() : undefined };
  };

  /** A new person, and a way to call the API as them. */
  const person = async (options: TokenOptions & { sub?: string } = {}) => {
    const sub = options.sub ?? `auth0|${randomUUID()}`;
    const bearer = await token(sub, options);
    return { sub, token: bearer, call: caller(bearer) };
  };

  return {
    app, build, issuer, key, log, newKey, person, provider, token,
    /** Somebody who isn't signed in. */
    visitor: { call: caller() },
    async stop() {
      await app.close();
      server.close();
      server.closeAllConnections();
    },
  };
}
