import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
export const TAG = process.env.TAG ?? "local";
export const BACKEND = ["user", "product", "cart", "inventory", "order", "notification", "gateway"];
export const IMAGES = [...BACKEND, "web"];

/** What the command did, also when it failed. */
export const docker = (args, env = {}) =>
  run("docker", args, { env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    ({ code, stdout, stderr }) => ({ code, stdout, stderr }),
  );
