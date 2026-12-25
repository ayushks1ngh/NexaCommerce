import { compare } from "@nexacommerce/service-kit";

// The shop's policy, decided for learning and not for a real market (ADR-009). The
// prices of products are final: no tax is calculated or shown.

const PRICE = "5.00";
const FREE_FROM = "50.00";

export const shippingFor = (subtotal: string) => (compare(subtotal, FREE_FROM) >= 0 ? "0.00" : PRICE);
