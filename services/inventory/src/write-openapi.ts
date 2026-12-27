import { writeContract } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";

// A test fails when the file no longer matches the code.
await writeContract(
  (options) => buildApp({ ...options, db: undefined as never, serviceKey: "" }),
  new URL("../openapi.json", import.meta.url),
);
