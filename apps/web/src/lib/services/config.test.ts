import { expect, it } from "vitest";
import { apiConfig } from "./config";

const auth = {
  AUTH0_DOMAIN: "tenant.auth0.com",
  AUTH0_CLIENT_ID: "id",
  AUTH0_CLIENT_SECRET: "secret",
  AUTH0_SECRET: "a".repeat(64),
  APP_BASE_URL: "http://localhost:3000",
};
const api = { API_URL: "http://127.0.0.1:4000/" };
const audience = { AUTH0_AUDIENCE: "https://api.nexacommerce.example" };

it("needs nothing, or only the API, for a shop without sign-in", () => {
  expect(apiConfig({})).toEqual({ url: null, audience: null });
  expect(apiConfig(api)).toEqual({ url: "http://127.0.0.1:4000/api/v1", audience: null });
  expect(apiConfig({ ...api, ...auth })).toEqual({ url: "http://127.0.0.1:4000/api/v1", audience: null });
  expect(apiConfig({ ...api, ...auth, ...audience }).audience).toBe(audience.AUTH0_AUDIENCE);
});

it("refuses half a configuration, naming what is missing", () => {
  expect(() => apiConfig({ ...auth, ...audience })).toThrow(/API_URL/);
  expect(() => apiConfig({ ...audience, ...api })).toThrow(/sign-in/);
});

it("points out settings from before there was a gateway", () => {
  // Ignored silently, the shop would just be empty.
  expect(() => apiConfig({ PRODUCT_SERVICE_URL: "http://127.0.0.1:4002" })).toThrow(/PRODUCT_SERVICE_URL.*API_URL/);
  expect(apiConfig({ PRODUCT_SERVICE_URL: "" }).url).toBeNull();
});
