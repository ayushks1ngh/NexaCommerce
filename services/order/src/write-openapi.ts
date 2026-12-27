import { writeContract } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";

// A test fails when the file no longer matches the code.
await writeContract(
  (options) => buildApp({ ...options, db: undefined as never, neighbours: undefined as never, payments: undefined as never, stock: undefined as never }),
  new URL("../openapi.json", import.meta.url),
);
