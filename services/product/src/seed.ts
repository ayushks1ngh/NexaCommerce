import { required } from "@nexacommerce/service-kit";
import { connect, type Db } from "./db/client.js";
import { categories, products } from "./db/schema.js";

// A small catalog to start with. Safe to repeat: what is there already stays.
const CATALOG = [
  { name: "Apparel", slug: "apparel", products: [
    ["APP-TEE-001", "Classic Cotton T-Shirt", "classic-cotton-t-shirt", "19.99", "A soft, breathable everyday t-shirt made from 100% combed cotton."],
    ["APP-HOOD-004", "Pullover Hoodie", "pullover-hoodie", "49.00", "A midweight fleece hoodie with a lined hood and front pocket."],
  ] },
  { name: "Accessories", slug: "accessories", products: [
    ["ACC-CAP-002", "Six-Panel Cap", "six-panel-cap", "24.50", "An adjustable cap with a structured crown and curved brim."],
  ] },
  { name: "Home", slug: "home", products: [
    ["HOM-MUG-003", "Ceramic Mug", "ceramic-mug", "12.00", "A 350ml stoneware mug with a comfortable handle."],
  ] },
] as const;

export async function seed(db: Db) {
  for (const [position, { products: items, ...category }] of CATALOG.entries()) {
    await db.insert(categories).values({ ...category, position }).onConflictDoNothing();
    const { id } = (await db.query.categories.findFirst({ where: (c, { eq }) => eq(c.slug, category.slug) }))!;
    for (const [sku, name, slug, priceAmount, description] of items) {
      await db
        .insert(products)
        .values({ sku, name, slug, priceAmount, description, priceCurrency: "USD", categoryId: id, status: "published", publishedAt: new Date() })
        .onConflictDoNothing();
    }
  }
}

if (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js")) {
  const { db, close } = connect(required(process.env, ["DATABASE_URL"])[0]!);
  await seed(db);
  await close();
  console.log("The sample catalog is in place.");
}
