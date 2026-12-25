import { describe, expect, it } from "vitest";
import { checkAccess } from "./access";
import { isAuthConfigured, userServiceConfig } from "./config";
import { pickClaims, ROLES_CLAIM, toUser } from "./user";

const env = {
  AUTH0_DOMAIN: "tenant.auth0.com",
  AUTH0_CLIENT_ID: "id",
  AUTH0_CLIENT_SECRET: "secret",
  AUTH0_SECRET: "a".repeat(64),
  APP_BASE_URL: "http://localhost:3000",
};

describe("isAuthConfigured", () => {
  it("is off without settings and on with all of them", () => {
    expect(isAuthConfigured({ AUTH0_DOMAIN: " " })).toBe(false);
    expect(isAuthConfigured(env)).toBe(true);
  });

  it("refuses partial or weak settings, without repeating their values", () => {
    expect(() => isAuthConfigured({ ...env, APP_BASE_URL: "" })).toThrow(
      /Missing: APP_BASE_URL/
    );
    expect(() => isAuthConfigured({ ...env, AUTH0_SECRET: "hunter2" })).toThrow(
      /^(?!.*hunter2).*openssl/
    );
  });
});

describe("userServiceConfig", () => {
  const service = {
    AUTH0_AUDIENCE: "https://api.nexacommerce.example",
    USER_SERVICE_URL: "http://127.0.0.1:4001/",
  };

  it("needs both settings, and sign-in", () => {
    expect(userServiceConfig(env)).toBeNull();
    expect(userServiceConfig({ ...env, ...service })).toEqual({
      audience: service.AUTH0_AUDIENCE,
      url: "http://127.0.0.1:4001",
    });
    expect(() =>
      userServiceConfig({ ...env, USER_SERVICE_URL: service.USER_SERVICE_URL })
    ).toThrow(/Missing: AUTH0_AUDIENCE/);
    expect(() => userServiceConfig(service)).toThrow(/sign-in/);
  });
});

describe("toUser", () => {
  const roles = (granted: unknown) =>
    toUser({ sub: "a|1", [ROLES_CLAIM]: granted }).roles;

  it("grants admin only for an exact role in a list", () => {
    expect(roles(["admin", "root"])).toEqual(["customer", "admin"]);
    for (const other of [undefined, "admin", ["Admin"], { admin: true }]) {
      expect(roles(other)).toEqual(["customer"]);
    }
  });

  it("copes with missing details", () => {
    expect(toUser({ sub: "a|1", name: "" })).toMatchObject({
      name: "Customer",
      emailVerified: false,
    });
  });
});

it("pickClaims drops claims the app doesn't use", () => {
  expect(pickClaims({ sub: "a|1", phone_number: "1" })).not.toHaveProperty(
    "phone_number"
  );
});

it("checkAccess covers nested paths but not lookalikes", () => {
  const customer = toUser({ sub: "a|1" });
  expect(checkAccess("/admin/orders", null)).toBe("sign-in");
  expect(checkAccess("/admin/orders", customer)).toBe("forbidden");
  expect(checkAccess("/account", customer)).toBe("allowed");
  expect(checkAccess("/administration", null)).toBe("allowed");
});
