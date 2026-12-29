import { resetDatabase } from "@nexacommerce/service-kit/testing";
import { MIGRATIONS } from "../src/db/migrate.js";

/** Before all tests. */
export default () => resetDatabase("notification", MIGRATIONS);
