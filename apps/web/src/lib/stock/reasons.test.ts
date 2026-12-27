import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MAX_CHANGE, readChange, REASONS } from "./reasons";

const read = (change: string) => {
  const form = new FormData();
  form.set("change", change);
  return readChange(form);
};

it("takes whole numbers other than zero", () => {
  expect(["10", "+3", " -2 ", "100000", "-100000"].map(read)).toEqual([10, 3, -2, 100_000, -100_000]);
  expect(["", "0", "-0", "1.5", "1e3", "x", "100001", "--1"].map(read)).toEqual(Array(8).fill(null));
});

it("offers the reasons and the limit of the service", () => {
  const { paths } = JSON.parse(readFileSync("../../services/inventory/openapi.json", "utf8"));
  const { change, reason } = paths["/v1/admin/stock/{productId}/adjustments"].post.requestBody.content["application/json"].schema.properties;
  expect([...reason.enum].sort()).toEqual(Object.keys(REASONS).sort());
  expect(change.anyOf[0].maximum).toBe(MAX_CHANGE);
});
