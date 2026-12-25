import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";

export { AUDIENCE, EMAIL } from "@nexacommerce/service-kit/testing";
export const { app: APP_URL, owner: OWNER_URL } = testDatabase("user");

export async function startService() {
  const { db, close } = connect(APP_URL);
  const service = await startTestService((options) => buildApp({ ...options, db }));
  return {
    ...service,
    db,
    async stop() {
      await service.stop();
      await close();
    },
  };
}

export type Service = Awaited<ReturnType<typeof startService>>;

export const home = {
  recipientName: "Casey Customer",
  line1: "1 Main Street",
  city: "Springfield",
  region: "IL",
  postalCode: "62701",
  countryCode: "US",
};
