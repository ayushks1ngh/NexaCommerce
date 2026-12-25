import { writeFileSync } from "node:fs";
import { buildApp } from "./app.js";

// `npm run openapi` writes the contract that clients are built against. A test
// fails when the file no longer matches the code.
const app = await buildApp({ db: undefined as never, issuer: "", audience: "", keys: undefined as never });
await app.ready();
writeFileSync(new URL("../openapi.json", import.meta.url), `${JSON.stringify(app.swagger(), null, 2)}\n`);
