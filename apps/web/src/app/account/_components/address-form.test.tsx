import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { expect, it, vi } from "vitest";
import { toValues } from "@/lib/users/address-form";
import { AddressForm } from "./address-form";

const countries = [
  { code: "DE", name: "Germany" },
  { code: "US", name: "United States" },
];

it("ties each error to its field and keeps what was typed", async () => {
  const values = { ...toValues(), city: "Kept City", countryCode: "DE" };
  const action = vi.fn(async () => ({
    values,
    errors: { line1: "This can't be blank." },
    message: "Please check the marked fields.",
  }));
  const { container } = render(
    <AddressForm action={action} initial={toValues()} countries={countries} />
  );
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.submit(container.querySelector("form")!);

  expect(await screen.findByRole("alert")).toHaveTextContent("marked fields");
  const line1 = screen.getByRole("textbox", { name: "Address" });
  expect(line1).toBeInvalid();
  expect(line1).toHaveAccessibleDescription("This can't be blank.");
  expect(screen.getByRole("textbox", { name: "City" })).toHaveValue("Kept City");
  expect(screen.getByRole("combobox", { name: "Country" })).toHaveValue("DE");
  expect(await axe(container)).toHaveNoViolations();
});

it("doesn't offer to stop using the default address", () => {
  render(
    <AddressForm action={vi.fn()} initial={{ ...toValues(), isDefault: true }} countries={countries} />
  );
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByText(/make another one the default/)).toBeInTheDocument();
});
