// Settings come from the environment and are checked once, at startup, so that a
// mistake stops a deployment instead of failing the first customer.

export type ServerConfig = {
  port: number;
  host: string;
  /** The identity provider, exactly as its tokens name it: https://…/ */
  issuer: string;
  audience: string;
  logLevel: string;
};
export type ServiceConfig = ServerConfig & { databaseUrl: string };

export type Env = Record<string, string | undefined>;

export function required(env: Env, names: string[]): string[] {
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(", ")}`);
  return names.map((name) => env[name]!.trim());
}

/** The key that services use among themselves (ADR-010). */
export function loadServiceKey(env: Env = process.env): string {
  const [key] = required(env, ["SERVICE_KEY"]) as [string];
  if (!/^[\w-]{32,}$/.test(key)) throw new Error("SERVICE_KEY needs at least 32 letters or digits. Create one with: openssl rand -hex 32");
  return key;
}

export function loadServerConfig(defaultPort: number, env: Env = process.env): ServerConfig {
  const [domain, audience] = required(env, ["AUTH0_DOMAIN", "AUTH0_AUDIENCE"]) as [string, string];
  if (!/^[a-z0-9.-]+$/i.test(domain)) {
    throw new Error("AUTH0_DOMAIN must be a host name, without https:// or a path");
  }
  const port = Number(env.PORT ?? defaultPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("PORT is not a port number");
  return { port, host: env.HOST ?? "127.0.0.1", issuer: `https://${domain}/`, audience, logLevel: env.LOG_LEVEL ?? "info" };
}

export function loadConfig(defaultPort: number, env: Env = process.env): ServiceConfig {
  // All at once, so that nobody has to find out about them one by one.
  const [databaseUrl] = required(env, ["DATABASE_URL", "AUTH0_DOMAIN", "AUTH0_AUDIENCE"]) as [string];
  return { ...loadServerConfig(defaultPort, env), databaseUrl };
}
