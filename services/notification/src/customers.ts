import { ask, Problem } from "@nexacommerce/service-kit";

const unavailable = () => new Problem(503, "NOTIFICATIONS_UNAVAILABLE", "Messages can't be shown right now.");

/** Who is asking, by the lasting ID that events use. Asked with the customer's own token. */
export type CustomerId = (authorization: string, requestId: string) => Promise<string>;

export const userService = (origin: string): CustomerId => async (authorization, requestId) => {
  const answer = await ask(`${origin}/v1/users/me`, unavailable, { authorization, requestId });
  if (answer.ok) return (answer.data as { id: string }).id;
  if (answer.code === "ACCOUNT_SUSPENDED") throw new Problem(403, answer.code, "This account is suspended.");
  throw unavailable();
};
