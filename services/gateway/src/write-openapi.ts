import { writeFileSync } from "node:fs";
import { contractFile, publicContract } from "./contract.js";

// A test fails when the file no longer matches the services.
writeFileSync(contractFile, `${JSON.stringify(publicContract(), null, 2)}\n`);
