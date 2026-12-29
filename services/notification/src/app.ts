import { createService, problems, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { Type } from "typebox";
import type { CustomerId } from "./customers.js";
import type { Db } from "./db/client.js";
import { list, markRead } from "./notifications.js";
import * as S from "./schemas.js";

export async function buildApp({ db, customerId, ...options }: ServiceOptions & { db: Db; customerId: CustomerId }) {
  const { app } = await createService(options, {
    title: "NexaCommerce Notification Service",
    description: "Tells customers what happened to their orders. It learns that from events.",
    ready: () => db.execute(sql`select 1`),
  });
  const me = (req: FastifyRequest) => customerId(req.headers.authorization!, req.id);
  const own = (summary: string) => ({ tags: ["Notifications"], summary, security: [{ accessToken: [] }] });

  app.get(
    "/v1/notifications",
    { schema: { ...own("Your messages, the latest first"), querystring: S.Paging, response: { 200: S.NotificationPage, ...problems(400, 401, 403) } } },
    async (req) => {
      const { items, ...rest } = await list(db, await me(req), req.query);
      return {
        items: items.map((n) => ({
          id: n.id, kind: n.kind, orderId: n.orderId, orderReference: n.orderReference, at: n.at.toISOString(), read: n.readAt !== null,
        })),
        ...rest,
      };
    },
  );
  app.post(
    "/v1/notifications/read",
    { schema: { ...own("Mark messages as read. Those that aren't yours are ignored"), body: S.Shown, response: { 204: Type.Null(), ...problems(400, 401, 403, 422) } } },
    async (req, reply) => {
      await markRead(db, await me(req), req.body.ids);
      return reply.code(204).send(null);
    },
  );
  return app;
}
