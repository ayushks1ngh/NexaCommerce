import { connect as connectTo } from "@nexacommerce/service-kit";
import * as schema from "./schema.js";

export const connect = (url: string) => connectTo("inventory-service", url, schema);

export type Db = ReturnType<typeof connect>["db"];
