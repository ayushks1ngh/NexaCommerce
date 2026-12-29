import { expect, it } from "vitest";
import { loadGatewayConfig } from "../src/config.js";
import { SERVICES } from "../src/services.js";

const urls = Object.fromEntries(SERVICES.map((s, i) => [`${s.toUpperCase()}_SERVICE_URL`, `http://127.0.0.1:${4001 + i}/`]));
const env = { AUTH0_DOMAIN: "tenant.auth0.com", AUTH0_AUDIENCE: "https://api.nexacommerce.example", ...urls };

it("needs to know every service, and no database", () => {
  const config = loadGatewayConfig(env);
  expect(config).toMatchObject({ port: 4000, host: "127.0.0.1", issuer: "https://tenant.auth0.com/", limits: { perMinute: 600, unlimited: [] } });
  expect(config.services.user).toBe("http://127.0.0.1:4001");
  expect(() => loadGatewayConfig({ ...env, ORDER_SERVICE_URL: "", CART_SERVICE_URL: " " })).toThrow(/CART_SERVICE_URL, ORDER_SERVICE_URL/);
  expect(() => loadGatewayConfig({ ...env, ORDER_SERVICE_URL: "localhost:4004" })).toThrow(/ORDER_SERVICE_URL/);
  expect(() => loadGatewayConfig({ ...env, ORDER_SERVICE_URL: "http://x/path" })).toThrow(/ORDER_SERVICE_URL/);
});

it("checks the limits", () => {
  const limits = (more: object) => loadGatewayConfig({ ...env, ...more }).limits;
  expect(limits({ REQUESTS_PER_MINUTE: "50", WEB_SERVER_ADDRESSES: "127.0.0.1, 10.0.0.0/8 ::1" }))
    .toMatchObject({ perMinute: 50, unlimited: ["127.0.0.1", "10.0.0.0/8", "::1"] });
  for (const bad of ["0", "-1", "many", "1.5"]) expect(() => limits({ REQUESTS_PER_MINUTE: bad }), bad).toThrow(/REQUESTS_PER_MINUTE/);
  for (const bad of ["web", "10.0.0.0/33", "10.0.0.0/", "10.0.0.0/x", "1.2.3.4/8/8", "0.0.0.0/0", "::/0"]) {
    expect(() => limits({ WEB_SERVER_ADDRESSES: bad }), bad).toThrow(/WEB_SERVER_ADDRESSES/);
  }
});
