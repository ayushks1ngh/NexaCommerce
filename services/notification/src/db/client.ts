import { connect as connectTo } from "@nexacommerce/service-kit";
import * as schema from "./schema.js";

export const connect = (url: string) => connectTo("notification-service", url, schema);

export type Db = ReturnType<typeof connect>["db"];
