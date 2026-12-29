import { isIP } from "node:net";
import { loadServerConfig, required, type Env, type ServerConfig } from "@nexacommerce/service-kit";
import type { Limits } from "./app.js";
import { SERVICES, type ServiceName } from "./services.js";

export type GatewayConfig = ServerConfig & { services: Record<ServiceName, string>; limits: Limits };

export function loadGatewayConfig(env: Env = process.env): GatewayConfig {
  const names = SERVICES.map((service) => `${service.toUpperCase()}_SERVICE_URL`);
  const services = Object.fromEntries(
    required(env, names).map((value, i) => {
      const url = URL.canParse(value) ? new URL(value) : null;
      if (!url || !/^https?:$/.test(url.protocol) || url.href !== `${url.origin}/`) {
        throw new Error(`${names[i]} must look like http://127.0.0.1:4001, without a path`);
      }
      return [SERVICES[i], url.origin];
    }),
  ) as Record<ServiceName, string>;

  const perMinute = Number(env.REQUESTS_PER_MINUTE ?? 600);
  if (!Number.isInteger(perMinute) || perMinute < 1) throw new Error("REQUESTS_PER_MINUTE must be a whole number above 0");
  const unlimited = (env.WEB_SERVER_ADDRESSES ?? "").split(/[\s,]+/).filter(Boolean);
  if (!unlimited.every(isNetwork)) {
    throw new Error("WEB_SERVER_ADDRESSES must be IP addresses or networks, for example 127.0.0.1, 10.0.0.0/8");
  }
  return {
    ...loadServerConfig(4000, env),
    services,
    // The web server waits 3 seconds, or 10 for an order. Giving up a little
    // earlier here means it gets an answer that says what happened.
    limits: { perMinute, unlimited, timeoutMs: 2500, slowTimeoutMs: 9000 },
  };
}

/** Not /0: "everybody" is never our web server. */
function isNetwork(text: string): boolean {
  const [address, bits, ...rest] = text.split("/") as [string, ...string[]];
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return false;
  return bits === undefined || (/^[1-9]\d{0,2}$/.test(bits) && Number(bits) <= (version === 4 ? 32 : 128));
}
