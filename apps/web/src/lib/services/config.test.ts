import { expect, it } from "vitest";
import { servicesConfig } from "./config";

const auth = {
  AUTH0_DOMAIN: "tenant.auth0.com",
  AUTH0_CLIENT_ID: "id",
  AUTH0_CLIENT_SECRET: "secret",
  AUTH0_SECRET: "a".repeat(64),
  APP_BASE_URL: "http://localhost:3000",
};
const users = { USER_SERVICE_URL: "http://127.0.0.1:4001/" };
const products = { PRODUCT_SERVICE_URL: "http://127.0.0.1:4002" };
const audience = { AUTH0_AUDIENCE: "https://api.nexacommerce.example" };

it("needs nothing, or only the catalog, for a shop without sign-in", () => {
  expect(servicesConfig({})).toEqual({ audience: null, users: null, products: null, carts: null, orders: null, stock: null, notifications: null });
  expect(servicesConfig(products).products).toBe("http://127.0.0.1:4002");
  expect(servicesConfig({ ...auth, ...users, ...audience }).users).toBe("http://127.0.0.1:4001");
});

it("refuses half a configuration, naming what is missing", () => {
  expect(() => servicesConfig({ ...auth, ...users })).toThrow(/^USER_SERVICE_URL.*AUTH0_AUDIENCE is missing/);
  expect(() => servicesConfig({ ...auth, CART_SERVICE_URL: "http://127.0.0.1:4003" })).toThrow(/^CART_SERVICE_URL/);
  expect(() => servicesConfig({ ...auth, ...audience, ...users, ...products, ORDER_SERVICE_URL: "http://127.0.0.1:4004" })).toThrow(/^ORDER_SERVICE_URL needs/);
  expect(() => servicesConfig({ ...auth, NOTIFICATION_SERVICE_URL: "http://127.0.0.1:4006" })).toThrow(/^NOTIFICATION_SERVICE_URL.*AUTH0_AUDIENCE/);
  expect(() => servicesConfig({ ...auth, ...audience, ...users, NOTIFICATION_SERVICE_URL: "http://127.0.0.1:4006" })).toThrow(/needs ORDER_SERVICE_URL/);
  expect(() => servicesConfig({ ...auth, ...audience })).toThrow(/PRODUCT_SERVICE_URL/);
  expect(() => servicesConfig({ ...audience, ...products })).toThrow(/sign-in/);
});
