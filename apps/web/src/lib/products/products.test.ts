import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readForm, toFormErrors, toInput, toSlug, toValues } from "./product-form";
import { pageHref, readSearch, SORTS, toAmount, toQuery } from "./search";

const contract = JSON.parse(readFileSync("../../services/product/openapi.json", "utf8"));

describe("the Product Service contract", () => {
  it("knows every filter and sorting the shop uses", () => {
    const parameters: { name: string; schema: { enum?: string[] } }[] =
      contract.paths["/v1/products"].get.parameters;
    const search = readSearch({ q: "a", category: "b", minPrice: "1", maxPrice: "2", cursor: "c" });
    const known = parameters.map((p) => p.name);
    expect([...new URLSearchParams(toQuery(search)).keys()].filter((name) => !known.includes(name))).toEqual([]);
    expect(SORTS.map((s) => s.value).sort()).toEqual(parameters.find((p) => p.name === "sort")!.schema.enum!.toSorted());
  });

  it("knows every field the product form sends", () => {
    const { schema } = contract.paths["/v1/admin/products"].post.requestBody.content["application/json"];
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(toInput(toValues())).sort());
  });
});

describe("a search from the address bar", () => {
  it("makes exact prices of what people type, and drops what isn't one", () => {
    expect(["5", "5.5", "05.50", " 10 "].map(toAmount)).toEqual(["5.00", "5.50", "5.50", "10.00"]);
    expect(["", "abc", "-1", "1e3", "1,50", "1.999", "."].map(toAmount)).toEqual(Array(7).fill(null));
    expect(toQuery(readSearch({ minPrice: "abc", sort: "evil", q: ["x", "y"] }))).toBe("q=x&sort=-publishedAt");
  });

  it("keeps the search on the way to the next page, and starts over without one", () => {
    const search = readSearch({ q: "mug & cup", sort: "price", cursor: "old" });
    expect(pageHref(search, "new")).toBe("/products?q=mug+%26+cup&sort=price&cursor=new");
    expect(pageHref(readSearch({ cursor: "x" }), "")).toBe("/products");
  });
});

describe("the product form", () => {
  it("makes a web address from the name", () => {
    expect(toSlug("  Crème Brûlée Set (6)! ")).toBe("creme-brulee-set-6");
    expect(toSlug("山田")).toBe(""); // the service then asks for one
    expect(toSlug(`${"a".repeat(99)} b`)).toBe("a".repeat(99));
  });

  it("sends an exact price, and no picture unless one was entered", () => {
    const form = new FormData();
    form.set("name", "Mug");
    form.set("price", "5");
    form.set("description", "One\r\nTwo");
    expect(toInput(readForm(form))).toMatchObject({
      slug: "mug", price: { amount: "5.00", currency: "USD" }, description: "One\nTwo", image: null,
    });
    form.set("imageAlt", "A mug");
    expect(toInput(readForm(form)).image).toEqual({ url: "", alt: "A mug" }); // refused, not silently dropped
  });

  it("puts the service's errors by the right fields", () => {
    expect(toFormErrors("VALIDATION_ERROR", { "price.amount": "x", name: "Too long" })).toEqual({
      price: "Enter a price above zero, such as 19.99.", name: "Too long",
    });
    expect(toFormErrors("ALREADY_USED", { slug: "Taken" })).toEqual({ slug: "Taken" });
  });
});
