import { createService, problems as anyProblems, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { Type } from "typebox";
import { addAddress, changeAddress, getAddress, listAddresses, removeAddress } from "./addresses.js";
import type { Db } from "./db/client.js";
import * as S from "./schemas.js";
import { changeProfile, changeStatus, currentUser, searchUsers } from "./users.js";

export async function buildApp({ db, ...options }: ServiceOptions & { db: Db }) {
  const { app, caller } = await createService(options, {
    title: "NexaCommerce User Service",
    description: "Profiles and addresses. Owner of the user database.",
    ready: () => db.execute(sql`select 1`),
  });
  // Every route starts here, which also stops suspended accounts, staff included.
  const me = async (req: FastifyRequest) => currentUser(db, caller(req));
  const admin = async (req: FastifyRequest, permission: string) => currentUser(db, caller(req, permission));

  const problems = (...codes: number[]) => anyProblems(401, 403, ...codes);
  const about = (tag: string, summary: string) => ({ tags: [tag], summary, security: [{ accessToken: [] }] });

  app.get(
    "/v1/users/me",
    { schema: { ...about("Profile", "Your profile. Created on the first call."), response: { 200: S.Profile, ...problems() } } },
    async (req) => view(await me(req)),
  );
  app.patch(
    "/v1/users/me",
    {
      schema: { ...about("Profile", "Change your profile"), body: S.ProfileChanges, response: { 200: S.Profile, ...problems(400, 422) } },
    },
    async (req) => view(await changeProfile(db, (await me(req)).id, req.body)),
  );

  app.get(
    "/v1/users/me/addresses",
    {
      schema: { ...about("Addresses", "Your addresses, the default first"), response: { 200: S.AddressList, ...problems() } },
    },
    async (req) => ({ items: (await listAddresses(db, (await me(req)).id)).map(view) }),
  );
  app.post(
    "/v1/users/me/addresses",
    {
      schema: {
        ...about("Addresses", "Add an address. The first one becomes the default."),
        body: S.NewAddress,
        response: { 201: S.Address, ...problems(400, 409, 422) },
      },
    },
    async (req, reply) => {
      const address = await addAddress(db, (await me(req)).id, req.body);
      return reply.code(201).header("location", `/v1/users/me/addresses/${address.id}`).send(view(address));
    },
  );
  app.get(
    "/v1/users/me/addresses/:addressId",
    {
      schema: { ...about("Addresses", "One of your addresses"), params: S.AddressId, response: { 200: S.Address, ...problems(400, 404) } },
    },
    async (req) => view(await getAddress(db, (await me(req)).id, req.params.addressId)),
  );
  app.patch(
    "/v1/users/me/addresses/:addressId",
    {
      schema: {
        ...about("Addresses", "Change some fields of an address"),
        params: S.AddressId,
        body: S.AddressChanges,
        response: { 200: S.Address, ...problems(400, 404, 422) },
      },
    },
    async (req) => view(await changeAddress(db, (await me(req)).id, req.params.addressId, req.body)),
  );
  app.delete(
    "/v1/users/me/addresses/:addressId",
    {
      schema: {
        ...about("Addresses", "Delete an address. The newest one left becomes the default if needed."),
        params: S.AddressId,
        response: { 204: Type.Null(), ...problems(400, 404) },
      },
    },
    async (req, reply) => {
      await removeAddress(db, (await me(req)).id, req.params.addressId);
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/v1/admin/users",
    {
      schema: {
        ...about("Administration", "Find users, newest first. Needs `users:read`."),
        querystring: S.UserSearch,
        response: { 200: S.UserPage, ...problems(400) },
      },
    },
    async (req) => {
      await admin(req, "users:read");
      const { q, cursor, limit = 20 } = req.query;
      const { items, page } = await searchUsers(db, { limit, ...(q && { q }), ...(cursor && { cursor }) });
      return { items: items.map(view), page };
    },
  );
  app.patch(
    "/v1/admin/users/:userId/status",
    {
      schema: {
        ...about("Administration", "Suspend or restore a user here. Doesn't touch Auth0. Needs `users:write`."),
        params: S.UserId,
        body: S.StatusChange,
        response: { 200: S.UserSummary, ...problems(400, 404, 409, 422) },
      },
    },
    async (req) => view(await changeStatus(db, await admin(req, "users:write"), req.params.userId, req.body)),
  );

  return app;
}

/** Times as text. The response schema then drops every field it doesn't name. */
function view<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
