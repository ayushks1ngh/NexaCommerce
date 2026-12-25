# ADR-008: Cart ownership, prices and repeated requests

- **Status:** ACCEPTED; implemented in `services/cart`
- **Date:** 2026-12-26

## Context

The cart is the first service that needs another one: only the Product Service knows
what is for sale and at what price. It is also the first where a person sends the same
small change many times, from several pages or over a bad connection.

## Decision

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Changing quantities | `PUT` with the new quantity | `POST` that adds | Repeating it is harmless, without storing request keys |
| "Add 2 more" | The web server reads the cart and sets the sum, with `If-Match` | The service adds | If two pages add at once, one is refused, reads again and tries again. Nothing is lost |
| Prices | Asked from the Product Service on every read | Copied into the cart | A copy would be wrong after the first price change |
| Price last seen | Kept, for display | Not kept | Lets the cart say "it was $10.00", and stay readable in an outage |
| Owner | The token's `sub` | The User Service's ID | See below |
| Guests | Sign in first | A cart in the browser | Merging two carts is after the MVP (PRD) |

### Why `sub`, although ADR-006 says otherwise

Our own user ID is only known to the User Service. Every click on "Add to cart" would
then need it, and carts would stop working whenever it does. A cart lives 90 days at
most, so after a change of identity provider the old ones are simply given up. Orders
are kept for years and will use our own ID.

So a suspended customer can still fill a cart. Checkout has to refuse them.

## Consequences

- Reading a cart costs one request to the Product Service, however full the cart is. It
  gets 2 seconds, then the cart shows the last seen prices.
- "The Product Service is down" and "no longer for sale" are different answers. A
  failure never makes products look withdrawn.
- The total is an estimate and is labelled so. An order must ask for prices again.
- The header has a link to the cart, but no number. The number would cost a request on
  every page.
- A price notice disappears once the customer changes the quantity, because they have
  seen the new price by then.

## Revisit when

Guests should be able to fill a cart, or the number in the header is worth its cost.
