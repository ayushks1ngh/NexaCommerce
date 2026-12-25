import { randomUUID } from "node:crypto";
import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";
import { categories, products } from "../src/db/schema.js";

export async function startService() {
  const { db, close } = connect(testDatabase("product").app);
  await db.delete(products);
  await db.delete(categories);
  const service = await startTestService((options) => buildApp({ ...options, db }));
  const staff = await service.person({ claims: { permissions: ["products:write", "products:publish"] } });

  const addCategory = async (name = `C ${randomUUID()}`) =>
    (await staff.call("POST", "/v1/admin/categories", { name, slug: slugOf(name) })).body as { id: string; slug: string };
  /** A product in the category given, published unless told otherwise. */
  const addProduct = async (categoryId: string, fields: object = {}, publish = true) => {
    const res = await staff.call("POST", "/v1/admin/products", { ...sample(categoryId), ...fields });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    if (publish) await staff.call("POST", `/v1/admin/products/${res.body.id}/publication`, { published: true });
    return res.body as { id: string; slug: string; version: number };
  };
  return {
    ...service, db, staff, addCategory, addProduct,
    async stop() {
      await service.stop();
      await close();
    },
  };
}

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function sample(categoryId: string) {
  const tag = randomUUID().slice(0, 8);
  return {
    sku: `SKU-${tag}`,
    slug: `product-${tag}`,
    name: `Product ${tag}`,
    price: { amount: "19.99", currency: "USD" },
    categoryId,
  };
}

export type Service = Awaited<ReturnType<typeof startService>>;
