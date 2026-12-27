import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { asService } from "@nexacommerce/service-kit";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { inventoryService } from "../src/stock.js";

// What goes over the wire. The end-to-end tests use the real Inventory Service.

const KEY = "k".repeat(32);
let answer: { status: number; body: unknown };
let seen: { method?: string; url?: string; key?: string; body: string }[] = [];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  seen.push({ method: req.method, url: req.url, key: req.headers.authorization, body });
  res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
});
let stock: ReturnType<typeof inventoryService>;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stock = inventoryService(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, KEY);
});
afterAll(() => void server.close());
beforeEach(() => void (seen = []));

const items = [{ productId: "p", quantity: 2 }];

it("asks with the key, and only for what the Inventory Service offers", async () => {
  answer = { status: 200, body: { ids: ["o"], items: [{ productId: "p", available: 3 }] } };
  expect(await stock.available(["p", "q"], "r")).toEqual(new Map([["p", 3]]));
  await stock.hold("o", items, "r");
  await stock.sell("o");
  await stock.giveBack("o");
  expect(await stock.heldFor(30)).toEqual(["o"]);
  expect(seen.map((r) => `${r.method} ${r.url} ${r.body}`)).toEqual([
    "GET /internal/stock?ids=p,q ",
    `PUT /internal/reservations/o ${JSON.stringify({ items })}`,
    "POST /internal/reservations/o/commit ",
    "POST /internal/reservations/o/release ",
    "GET /internal/reservations?heldForSeconds=30 ",
  ]);
  expect(seen.every((r) => r.key === asService(KEY))).toBe(true);

  const { paths } = JSON.parse(readFileSync(new URL("../../inventory/openapi.json", import.meta.url), "utf8"));
  for (const { method, url } of seen) {
    const path = url!.split("?")[0]!.replace("/o", "/{reservationId}");
    expect(paths[path]?.[method!.toLowerCase()], `${method} ${path}`).toBeDefined();
  }
});

it("tells missing stock from every other failure", async () => {
  answer = { status: 409, body: { code: "OUT_OF_STOCK" } };
  await expect(stock.hold("o", items, "r")).rejects.toMatchObject({ status: 409, code: "OUT_OF_STOCK" });
  for (answer of [{ status: 409, body: { code: "RESERVATION_DIFFERS" } }, { status: 401, body: { code: "UNAUTHENTICATED" } }, { status: 500, body: {} }]) {
    for (const work of [() => stock.hold("o", items, "r"), () => stock.sell("o"), () => stock.giveBack("o"), () => stock.available(["p"], "r"), () => stock.heldFor(1)]) {
      await expect(work()).rejects.toMatchObject({ status: 503, detail: "Ordering isn't possible right now." });
    }
  }
});
