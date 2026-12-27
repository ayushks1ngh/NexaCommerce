import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { expect, it } from "vitest";
import { OrderDetail } from "@/app/orders/_components/order-detail";
import { PAYMENT, STATUS } from "@/lib/orders/labels";
import type { AdminOrder } from "@/lib/orders/types";
import { CheckoutForm } from "./checkout-form";

const usd = (amount: string) => ({ amount, currency: "USD" });
const contract = JSON.parse(readFileSync("../../services/order/openapi.json", "utf8"));

it("asks for an address and a payment, and says what it costs", async () => {
  const choices = (...values: string[]) => values.map((value) => ({ value, label: value }));
  const { container } = render(
    <CheckoutForm action={async () => ({})} addresses={choices("Home", "Work")} payments={choices("Good", "Bad")} total="$35.00" />
  );
  expect(screen.getByRole("group", { name: "Ship to" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Home" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Bad" })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Pay $35.00 with Razorpay" })).toBeEnabled();
  // Nobody may think that this is a real payment, or type in a card number.
  expect(container).toHaveTextContent("Razorpay isn't connected yet. No money is taken");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
});

it("shows an order, and to staff also who changed it", async () => {
  const order: AdminOrder = {
    id: "1", reference: "NX-ABC", customerId: "7", status: "shipped", paymentMethod: "test_approve", createdAt: "2026-12-26T10:00:00Z",
    subtotal: usd("60.00"), shipping: usd("0.00"), total: usd("60.00"), nextStatuses: ["delivered"],
    items: [{ productId: "1", sku: "M", name: "Mug", quantity: 3, unitPrice: usd("20.00"), lineTotal: usd("60.00") }],
    address: { recipientName: "Casey", line1: "1 Main Street", line2: null, city: "Berlin", region: null, postalCode: null, countryCode: "DE" },
    timeline: [{ status: "confirmed", at: "2026-12-26T10:00:01Z", actor: null }, { status: "shipped", at: "2026-12-27T08:30:00Z", actor: "auth0|avery" }],
  };
  const { container } = render(<OrderDetail order={order} />);
  expect(container).toHaveTextContent("ShippingFree");
  expect(container).toHaveTextContent("Germany");
  expect(container).toHaveTextContent(/ShippedDec 27, 2026, 8:30\sAM UTC by auth0\|avery/);
  expect(container).toHaveTextContent("by the system");
  expect(container).toHaveTextContent("Razorpay (preview)No money was taken");
  expect(await axe(container)).toHaveNoViolations();
});

it("has words for every status and payment of the service", () => {
  const order = contract.paths["/v1/orders"].post;
  const enumOf = (schema: { enum: string[] }) => [...schema.enum].sort();
  expect(enumOf(order.responses["201"].content["application/json"].schema.properties.status)).toEqual(Object.keys(STATUS).sort());
  expect(enumOf(order.requestBody.content["application/json"].schema.properties.paymentMethod)).toEqual(Object.keys(PAYMENT).sort());
});
