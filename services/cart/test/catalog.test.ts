import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { productService } from "../src/catalog.js";
import { compare, minus, sum, times } from "@nexacommerce/service-kit";

let answer: RequestListener;
const server = createServer((req, res) => answer(req, res));
beforeAll(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)));
afterAll(() => {
  server.close();
  server.closeAllConnections();
});
const ask = (ids: string[]) => productService(`http://127.0.0.1:${(server.address() as AddressInfo).port}`).find(ids, "request-1");

it("asks for all products at once, and passes the request ID on", async () => {
  const [a, b] = [randomUUID(), randomUUID()];
  const seen: unknown[] = [];
  answer = (req, res) => {
    seen.push(req.url, req.headers["x-request-id"], req.headers.authorization);
    res.end(JSON.stringify({ items: [{ id: a }] }));
  };
  expect([...(await ask([a, b])).keys()]).toEqual([a]);
  expect(seen).toEqual([`/v1/products?limit=100&ids=${a},${b}`, "request-1", undefined]);
  expect((await ask([])).size).toBe(0);
  expect(seen).toHaveLength(3); // an empty cart asks nobody
});

it("reports every kind of failure as unavailable, never as an empty shop", async () => {
  const failures: RequestListener[] = [
    (_, res) => void res.writeHead(500).end('{"items":[]}'),
    (_, res) => void res.end("<html>"),
    (_, res) => void res.end("{}"),
    (_, res) => void res.destroy(),
    () => {}, // never answers
  ];
  for (answer of failures) await expect(ask([randomUUID()])).rejects.toMatchObject({ code: "CATALOG_UNAVAILABLE" });
});

it("uses only what the Product Service's contract promises", () => {
  const { paths } = JSON.parse(readFileSync(new URL("../../product/openapi.json", import.meta.url), "utf8"));
  const operation = paths["/v1/products"].get;
  expect(operation.security).toBeUndefined();
  const parameter = (name: string) => operation.parameters.find((p: { name: string }) => p.name === name).schema;
  expect(parameter("limit").maximum).toBe(100);
  const fifty = Array.from({ length: 50 }, () => randomUUID()).join(",");
  expect(fifty).toMatch(new RegExp(parameter("ids").pattern));
  const product = operation.responses["200"].content["application/json"].schema.properties.items.items;
  expect(product.required).toEqual(expect.arrayContaining(["id", "slug", "name", "price", "image"]));
});

it("calculates in cents", () => {
  expect(times("0.10", 3)).toBe("0.30");
  expect(times("19.99", 20)).toBe("399.80");
  expect(sum(["0.01", "0.02"])).toBe("0.03");
  expect(sum([])).toBe("0.00");
  expect(minus("50.00", "0.01")).toBe("49.99");
  expect([compare("9.99", "10.00") < 0, compare("5.00", "5.00")]).toEqual([true, 0]);
  expect(times("999999999.99", 20)).toBe("19999999999.80");
});
