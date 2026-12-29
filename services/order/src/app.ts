import { createService, problems, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { placeOrder, quote, type Checkout } from "./checkout.js";
import type { Order } from "./db/schema.js";
import * as O from "./orders.js";
import * as S from "./schemas.js";

export async function buildApp({ db, neighbours, payments, stock, ...options }: ServiceOptions & Checkout) {
  const { app, caller } = await createService(options, {
    title: "NexaCommerce Order Service",
    description: "Turns a cart into an order and keeps it. Payments are fake until the Payment Service exists.",
    ready: () => db.execute(sql`select 1`),
  });
  const checkout = { db, neighbours, payments, stock };
  const asker = (req: FastifyRequest) => ({ authorization: req.headers.authorization!, requestId: req.id });

  const own = (summary: string) => ({ tags: ["Orders"], summary, security: [{ accessToken: [] }] });
  app.get(
    "/v1/checkout",
    { schema: { ...own("What ordering your cart costs now"), response: { 200: S.Quote, ...problems(401, 403, 409) } } },
    async (req) => {
      caller(req);
      const { lines, ...q } = await quote(checkout, asker(req));
      return { cartVersion: q.cartVersion, items: lines.map((l) => ({ ...itemView(l), available: l.available })), ...sums(q) };
    },
  );
  app.post(
    "/v1/orders",
    {
      schema: {
        ...own("Order your cart. The answer's status says whether it is paid"),
        headers: S.RequestKey, body: S.NewOrder, response: { 201: S.Order, ...problems(400, 401, 403, 409, 422) },
      },
    },
    async (req, reply) => {
      const { subject } = caller(req);
      const id = await placeOrder(checkout, asker(req), subject, req.headers["idempotency-key"], req.body, req.log);
      return reply.code(201).header("location", `/v1/orders/${id}`).send(view(await O.getOrder(db, id, subject)));
    },
  );
  app.get(
    "/v1/orders",
    { schema: { ...own("Your orders, the newest first"), querystring: S.Paging, response: { 200: S.OrderPage, ...problems(400, 401, 403) } } },
    async (req) => pageView(await O.listOwn(db, caller(req).subject, req.query)),
  );
  app.get(
    "/v1/orders/:orderId",
    { schema: { ...own("One of your orders"), params: S.OrderId, response: { 200: S.Order, ...problems(400, 401, 403, 404) } } },
    async (req) => view(await O.getOrder(db, req.params.orderId, caller(req).subject)),
  );

  const staff = (summary: string, permission: string) => ({
    tags: ["Administration"], summary: `${summary}. Needs \`${permission}\`.`, security: [{ accessToken: [] }],
  });
  app.get(
    "/v1/admin/orders",
    { schema: { ...staff("All orders, the newest first", "orders:read"), querystring: S.AdminSearch, response: { 200: S.OrderPage, ...problems(400, 401, 403) } } },
    async (req) => {
      caller(req, "orders:read");
      return pageView(await O.listAll(db, req.query));
    },
  );
  app.get(
    "/v1/admin/orders/:orderId",
    { schema: { ...staff("One order", "orders:read"), params: S.OrderId, response: { 200: S.AdminOrder, ...problems(400, 401, 403, 404) } } },
    async (req) => {
      caller(req, "orders:read");
      return adminView(await O.getOrder(db, req.params.orderId));
    },
  );
  app.post(
    "/v1/admin/orders/:orderId/transitions",
    {
      schema: {
        ...staff("Mark an order as shipped or delivered", "orders:write"),
        params: S.OrderId, body: S.Transition, response: { 200: S.AdminOrder, ...problems(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      const { subject } = caller(req, "orders:write");
      await O.transition(db, req.params.orderId, req.body.status, subject, req.id);
      return adminView(await O.getOrder(db, req.params.orderId));
    },
  );
  return app;
}

const usd = (amount: string) => ({ amount, currency: "USD" });
const sums = (o: { subtotal: string; shipping: string; total: string }) => ({
  subtotal: usd(o.subtotal), shipping: usd(o.shipping), total: usd(o.total),
});
const itemView = (i: { productId: string; sku: string; name: string; quantity: number; unitPrice: string; lineTotal: string }) => ({
  productId: i.productId, sku: i.sku, name: i.name, quantity: i.quantity, unitPrice: usd(i.unitPrice), lineTotal: usd(i.lineTotal),
});
const summary = (o: Order) => ({
  id: o.id, reference: o.reference, status: o.status, total: usd(o.total), createdAt: o.createdAt.toISOString(),
});
const pageView = ({ items, page }: Awaited<ReturnType<typeof O.listAll>>) => ({
  items: items.map((o) => ({ ...summary(o), itemCount: o.itemCount })), page,
});
const detail = (o: O.FullOrder) => ({
  ...summary(o), ...sums(o), items: o.items.map(itemView), address: o.address, paymentMethod: o.paymentMethod,
});
const view = (o: O.FullOrder) => ({ ...detail(o), timeline: o.events.map((e) => ({ status: e.status, at: e.at.toISOString() })) });
const adminView = (o: O.FullOrder) => ({
  ...detail(o), customerId: o.customerId, version: o.version, nextStatuses: O.nextStatuses(o.status),
  timeline: o.events.map((e) => ({ status: e.status, at: e.at.toISOString(), actor: e.actor })),
});
