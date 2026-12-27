import { createHash } from "node:crypto";
import { required } from "@nexacommerce/service-kit";
import { connect } from "./db/client.js";
import { adjust } from "./stock.js";

// 25 of every product that is for sale, to try the shop. Safe to repeat: each
// product gets them once.

const [databaseUrl, products] = required(process.env, ["DATABASE_URL", "PRODUCT_SERVICE_URL"]) as [string, string];
const { db, close } = connect(databaseUrl);
const res = await fetch(new URL("/v1/products?limit=100", products));
if (!res.ok) throw new Error(`The Product Service answered ${res.status}`);
const { items } = (await res.json()) as { items: { id: string }[] };
for (const { id } of items) {
  const hash = createHash("sha256").update(`sample ${id}`).digest("hex");
  const key = hash.slice(0, 32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  await adjust(db, id, { change: 25, reason: "received", note: "Sample stock" }, "sample", key);
}
await close();
console.log(`${items.length} products have sample stock.`);
