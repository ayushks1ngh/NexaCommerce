import { createService, problems, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import * as R from "./reservations.js";
import * as S from "./schemas.js";
import { adjust, levels, stockOf, type Level } from "./stock.js";

/** From here on customers are told how many are left. */
const FEW = 5;

export async function buildApp({ db, serviceKey, ...options }: ServiceOptions & { db: Db; serviceKey: string }) {
  const { app, caller } = await createService(options, {
    title: "NexaCommerce Inventory Service",
    description: "Knows how many there are of each product, and holds them for orders.",
    ready: () => db.execute(sql`select 1`),
    publicRoutes: ["/v1/stock"],
    serviceKey,
  });
  const split = (ids: string) => [...new Set(ids.toLowerCase().split(","))];

  app.get(
    "/v1/stock",
    { schema: { tags: ["Stock"], summary: "Whether products can be bought now", querystring: S.Ids, response: { 200: S.Availability, ...problems(400) } } },
    async (req) => ({ items: (await levels(db, split(req.query.ids))).map(availability) }),
  );

  const staff = (summary: string, permission: string) => ({
    tags: ["Administration"], summary: `${summary}. Needs \`${permission}\`.`, security: [{ accessToken: [] }],
  });
  app.get(
    "/v1/admin/stock",
    { schema: { ...staff("Exact numbers", "inventory:read"), querystring: S.Ids, response: { 200: S.Levels, ...problems(400, 401, 403) } } },
    async (req) => {
      caller(req, "inventory:read");
      return { items: await levels(db, split(req.query.ids)) };
    },
  );
  app.get(
    "/v1/admin/stock/:productId",
    { schema: { ...staff("One product with its latest changes", "inventory:read"), params: S.ProductId, response: { 200: S.Stock, ...problems(400, 401, 403) } } },
    async (req) => {
      caller(req, "inventory:read");
      return view(await stockOf(db, req.params.productId.toLowerCase()));
    },
  );
  app.post(
    "/v1/admin/stock/:productId/adjustments",
    {
      schema: {
        ...staff("Add or take away stock. The product isn't looked up, so a wrong ID gets stock too", "inventory:write"),
        params: S.ProductId, headers: S.RequestKey, body: S.Adjustment, response: { 200: S.Stock, ...problems(400, 401, 403, 409, 422) },
      },
    },
    async (req) => {
      const { subject } = caller(req, "inventory:write");
      const id = req.params.productId.toLowerCase();
      await adjust(db, id, req.body, subject, req.headers["idempotency-key"]);
      return view(await stockOf(db, id));
    },
  );

  const internal = (summary: string) => ({ tags: ["For the Order Service"], summary, security: [{ serviceKey: [] }] });
  app.get(
    "/internal/stock",
    { schema: { ...internal("Exact numbers"), querystring: S.Ids, response: { 200: S.Levels, ...problems(400, 401) } } },
    async (req) => ({ items: await levels(db, split(req.query.ids)) }),
  );
  app.get(
    "/internal/reservations",
    { schema: { ...internal("Reservations that are still held after some time, up to 1000"), querystring: S.Overdue, response: { 200: S.ReservationIds, ...problems(400, 401) } } },
    async (req) => ({ ids: await R.overdue(db, req.query.heldForSeconds) }),
  );
  app.put(
    "/internal/reservations/:reservationId",
    {
      schema: {
        ...internal("Hold stock for an order: all of it or nothing"),
        params: S.ReservationId, body: S.Wanted, response: { 200: S.Done, ...problems(400, 401, 409, 422) },
      },
    },
    async (req) => {
      const items = req.body.items.map((i) => ({ productId: i.productId.toLowerCase(), quantity: i.quantity }));
      await R.hold(db, req.params.reservationId, items);
      return { status: "held" as const };
    },
  );
  const step = { params: S.ReservationId, response: { 200: S.Done, ...problems(400, 401, 404, 409) } };
  app.post("/internal/reservations/:reservationId/commit", { schema: { ...internal("The order is paid: the stock is sold"), ...step } }, async (req) => {
    await R.commit(db, req.params.reservationId);
    return { status: "committed" as const };
  });
  app.post("/internal/reservations/:reservationId/release", { schema: { ...internal("The order won't happen: give the stock back"), ...step } }, async (req) => {
    await R.release(db, req.params.reservationId);
    return { status: "released" as const };
  });
  return app;
}

function availability({ productId, available }: Level) {
  if (available === 0) return { productId, availability: "out_of_stock" as const, left: 0 };
  return available <= FEW ? { productId, availability: "low" as const, left: available } : { productId, availability: "in_stock" as const, left: null };
}
const view = ({ movements, ...level }: Awaited<ReturnType<typeof stockOf>>) => ({
  ...level,
  movements: movements.map((m) => ({
    id: m.id, change: m.change, onHand: m.onHand, reason: m.reason, note: m.note, actor: m.actor, orderId: m.reservationId, at: m.at.toISOString(),
  })),
});
