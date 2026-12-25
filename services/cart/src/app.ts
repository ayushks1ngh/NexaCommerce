import { createService, IfMatch, problems, versionIn, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Static } from "typebox";
import * as C from "./carts.js";
import type { Catalog } from "./catalog.js";
import type { Db } from "./db/client.js";
import { Cart, ProductId, Quantity } from "./schemas.js";

export async function buildApp({ db, catalog, ...options }: ServiceOptions & { db: Db; catalog: Catalog }) {
  const { app, caller } = await createService(options, {
    title: "NexaCommerce Cart Service",
    description:
      "What signed-in customers want to buy. Prices are estimates: an order checks price and availability again.",
    // Not the Product Service: carts can be read without it.
    ready: () => db.execute(sql`select 1`),
  });

  const own = (summary: string) => ({ tags: ["Cart"], summary, security: [{ accessToken: [] }] });
  /** The person's cart comes from the token. No route accepts anybody else's. */
  const change = (req: FastifyRequest, headers: Static<typeof IfMatch>) => ({
    owner: caller(req).subject,
    version: versionIn(headers),
    requestId: req.id,
  });
  const answer = async (req: FastifyRequest, reply: FastifyReply) => {
    const cart = await C.readCart(db, catalog, caller(req).subject, req.id);
    if (!cart.current) req.log.warn("product service unavailable");
    reply.header("etag", `"${cart.version}"`);
    return cart;
  };

  app.get(
    "/v1/carts/current",
    { schema: { ...own("Your cart, with current prices"), response: { 200: Cart, ...problems(401, 403) } } },
    answer,
  );
  app.put(
    "/v1/carts/current/items/:productId",
    {
      schema: {
        ...own("Set how many of a product are in your cart. Safe to repeat"),
        params: ProductId, headers: IfMatch, body: Quantity,
        response: { 200: Cart, ...problems(400, 401, 403, 409, 412, 422) },
      },
    },
    async (req, reply) => {
      await C.setQuantity(db, catalog, req.params.productId, req.body.quantity, change(req, req.headers));
      return answer(req, reply);
    },
  );
  app.delete(
    "/v1/carts/current/items/:productId",
    {
      schema: {
        ...own("Take a product out of your cart. Safe to repeat"),
        params: ProductId, headers: IfMatch, response: { 200: Cart, ...problems(400, 401, 403, 412) },
      },
    },
    async (req, reply) => {
      await C.removeItem(db, req.params.productId, change(req, req.headers));
      return answer(req, reply);
    },
  );
  app.delete(
    "/v1/carts/current",
    { schema: { ...own("Empty your cart"), headers: IfMatch, response: { 200: Cart, ...problems(400, 401, 403, 412) } } },
    async (req, reply) => {
      await C.emptyCart(db, change(req, req.headers));
      return answer(req, reply);
    },
  );
  return app;
}
