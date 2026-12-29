import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { SERVICES, type ServiceName } from "./services.js";

// What is public. `openapi.json` is made from the contracts of the services
// (`npm run openapi`), and the gateway passes on exactly what is in it. So a new
// public address is always a change to that file, which somebody reviews.

type Operation = { security?: Record<string, unknown>[]; "x-service"?: ServiceName };
type Contract = { paths: Record<string, Record<string, Operation>>; components?: { schemas?: Record<string, unknown> } };
export type Route = { method: string; path: string; service: ServiceName; signIn: boolean };

const PREFIX = "/api";

const fromFiles = () =>
  Object.fromEntries(SERVICES.map((s) => [s, JSON.parse(readFileSync(new URL(`../../${s}/openapi.json`, import.meta.url), "utf8")) as object]));

/** The contracts of the services as one. Stops at anything it doesn't know how to treat. */
export function publicContract(services: Record<string, object> = fromFiles()) {
  const paths: Contract["paths"] = {};
  const schemas: Record<string, unknown> = {};
  for (const [service, contract] of Object.entries(services) as [ServiceName, Contract][]) {
    for (const [path, operations] of Object.entries(contract.paths)) {
      if (path.startsWith("/internal/")) continue;
      if (!path.startsWith("/v1/")) throw new Error(`${service} has ${path}, which is neither /v1/ nor /internal/`);
      if (paths[PREFIX + path]) throw new Error(`${path} is in both ${service} and another service`);
      paths[PREFIX + path] = Object.fromEntries(
        Object.entries(operations).map(([method, operation]) => {
          const name = `${method.toUpperCase()} ${service} ${path}`;
          const { security } = operation;
          if (security && !isDeepStrictEqual(security, [{ accessToken: [] }])) throw new Error(`${name}: unknown kind of sign-in`);
          if (!security && method !== "get") throw new Error(`${name} changes something without sign-in`);
          return [method, { ...operation, "x-service": service }];
        }),
      );
    }
    for (const [name, schema] of Object.entries(contract.components?.schemas ?? {})) {
      if (name in schemas && !isDeepStrictEqual(schemas[name], schema)) throw new Error(`The schema ${name} differs in ${service}`);
      schemas[name] = schema;
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "NexaCommerce API",
      version: "1.0.0",
      description: "Everything that is public, in one place. Made from the contracts of the services; don't edit.",
    },
    components: { securitySchemes: { accessToken: { type: "http", scheme: "bearer", bearerFormat: "JWT" } }, schemas },
    paths,
  };
}

export const contractFile = new URL("../openapi.json", import.meta.url);

export function routes(): Route[] {
  const { paths } = JSON.parse(readFileSync(contractFile, "utf8")) as Contract;
  return Object.entries(paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, operation]) => ({
      method: method.toUpperCase(), path, service: operation["x-service"]!, signIn: operation.security !== undefined,
    })),
  );
}
