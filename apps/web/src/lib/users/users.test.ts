import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readForm, toInput, toValues } from "./address-form";
import { COUNTRIES } from "./countries";

const contract = JSON.parse(
  readFileSync("../../services/user/openapi.json", "utf8")
);

describe("the User Service contract", () => {
  const body =
    contract.paths["/v1/users/me/addresses"].post.requestBody.content[
      "application/json"
    ].schema;

  it("accepts exactly the countries we offer", () => {
    const offered = COUNTRIES.map((c) => c.code).sort();
    expect(offered).toEqual([...body.properties.countryCode.enum].sort());
    // Every one has a real name, not its code.
    expect(COUNTRIES.filter((c) => c.name === c.code)).toEqual([]);
  });

  it("knows every field the form sends", () => {
    const sent = Object.keys(toInput({ ...toValues(), isDefault: true }));
    expect(Object.keys(body.properties).sort()).toEqual(sent.sort());
  });
});

describe("the address form", () => {
  it("sends empty optional fields as null and keeps required ones as typed", () => {
    const form = new FormData();
    form.set("line1", " 1 Main Street ");
    form.set("region", "  ");
    const values = readForm(form);
    expect(values).toMatchObject({ line1: " 1 Main Street ", isDefault: false });
    expect(toInput(values)).toEqual({
      recipientName: "",
      line1: " 1 Main Street ",
      line2: null,
      city: "",
      region: null,
      postalCode: null,
      countryCode: "",
    });
  });
});
