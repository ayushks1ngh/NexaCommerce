import { generateKeyPairSync, randomUUID, type KeyObject } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { InjectOptions } from "fastify";
import { SignJWT } from "jose";
import { buildApp } from "../src/app.js";
import { auth0Keys } from "../src/auth.js";
import { connect } from "../src/db/client.js";
import { APP_URL } from "./database.js";

export const AUDIENCE = "https://api.nexacommerce.example";
export const EMAIL = "https://nexacommerce.example/email";

const newKey = (kid: string) => ({ kid, ...generateKeyPairSync("rsa", { modulusLength: 2048 }) });

/** The service with a real database and a stand-in for Auth0 that signs tokens. */
export async function startService() {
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

  const { db, close } = connect(APP_URL);
  const log: string[] = [];
  const build = async () => {
    const app = await buildApp({ db, issuer, audience: AUDIENCE, keys: auth0Keys(issuer), logger: { level: "info", stream: { write: (l) => void log.push(l) } } });
    await app.ready();
    return app;
  };
  const app = await build();

  type TokenOptions = { alg?: string; claims?: Record<string, unknown>; expires?: number; key?: { kid: string; privateKey: KeyObject } };
  const token = (sub: string, { alg = "RS256", claims = {}, expires = 600, key: signer = key }: TokenOptions = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: issuer, aud: AUDIENCE, sub, iat: now, exp: now + expires, ...claims })
      .setProtectedHeader({ alg, kid: signer.kid })
      .sign(signer.privateKey);
  };

  /** A new person, and a way to call the API as them. */
  const person = async (options: TokenOptions & { sub?: string } = {}) => {
    const sub = options.sub ?? `auth0|${randomUUID()}`;
    const bearer = await token(sub, options);
    const call = async (method: InjectOptions["method"], url: string, body?: object) => {
      const res = await app.inject({
        method: method!,
        url,
        headers: { authorization: `Bearer ${bearer}` },
        ...(body && { payload: body }),
      });
      return { status: res.statusCode, headers: res.headers, body: res.body ? res.json() : undefined };
    };
    return { sub, token: bearer, call };
  };

  return {
    app, build, db, issuer, key, log, newKey, person, provider, token,
    async stop() {
      await app.close();
      await close();
      server.close();
      server.closeAllConnections();
    },
  };
}

export type Service = Awaited<ReturnType<typeof startService>>;

export const home = {
  recipientName: "Casey Customer",
  line1: "1 Main Street",
  city: "Springfield",
  region: "IL",
  postalCode: "62701",
  countryCode: "US",
};
