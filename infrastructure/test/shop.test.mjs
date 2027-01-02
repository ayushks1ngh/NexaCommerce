// The whole shop in containers, as shop.yaml describes it, with a stand-in for Auth0.
// Its containers and data have their own name and are deleted afterwards: they never
// touch those of local development. Needs the images built, see images.test.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openBrowser } from "../../apps/web/e2e/browser.mjs";
import { BACKEND, docker } from "./docker.mjs";

const PROVIDER = "tenant.auth.test";
const PROJECT = `nexa-test-${randomBytes(3).toString("hex")}`;
const files = ["../local/shop.yaml", "identity.yaml"].flatMap((f) => ["-f", join(import.meta.dirname, f)]);
const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const env = {};
const compose = (...args) => docker(["compose", "--progress", "quiet", "-p", PROJECT, ...files, ...args], env);
async function must(...args) {
  const { code, stdout, stderr } = await compose(...args);
  if (code === 0) return stdout;
  const { stdout: state } = await compose("ps", "-a", "--format", "{{.Service}}: {{.Status}}");
  const troubled = state.trim().split("\n").filter((line) => !/Exited \(0\)|\(healthy\)/.test(line)).map((line) => line.split(":")[0]);
  const { stdout: logs } = troubled[0] ? await compose("logs", "--tail", "40", ...troubled) : { stdout: "" };
  throw new Error(`compose ${args.join(" ")}:\n${stderr}\n${state}\n${logs}`);
}
const up = () => must("up", "-d", "--no-build", "--wait", "--wait-timeout", "150");

let browser;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "nexa-shop-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${PROVIDER}`,
    "-addext", `subjectAltName=DNS:${PROVIDER}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  // The user in the containers is somebody else. The key is worth nothing after this.
  for (const [path, mode] of [[dir, 0o755], [key, 0o644], [cert, 0o644]]) chmodSync(path, mode);
  const [web, gateway, postgres, broker, identity] = await Promise.all(Array.from({ length: 5 }, freePort));
  Object.assign(env, {
    TEST_DIR: dir, WEB_PORT: web, GATEWAY_PORT: gateway, POSTGRES_PORT: postgres, BROKER_PORT: broker, IDENTITY_PORT: identity,
    AUTH0_DOMAIN: PROVIDER, AUTH0_CLIENT_ID: "nexa-test", AUTH0_CLIENT_SECRET: randomBytes(24).toString("hex"),
    AUTH0_SECRET: randomBytes(32).toString("hex"), AUTH0_AUDIENCE: "https://api.nexacommerce.example",
    SERVICE_KEY: randomBytes(32).toString("hex"),
  });
  browser = () => openBrowser({ base: `http://localhost:${web}`, provider: { host: PROVIDER, port: identity, ca: readFileSync(cert) } });
  await up();
  await must("run", "--rm", "sample");
});
after(() => compose("--profile", "sample", "down", "-v", "--timeout", "5"));

const text = (html) => html.replaceAll("<!-- -->", "").replace(/<script[\s\S]*?<\/script>/g, "");
async function until(what, check) {
  for (let i = 0; i < 60; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail(`${what} didn't happen`);
}

let reference;
test("a customer signs in, orders, and gets a message about it", async () => {
  const casey = browser();
  await casey.signIn("casey");
  assert.match(text(await casey.read("/products")), /Ceramic Mug/);
  await casey.submit("/account/addresses/new?for=checkout", "Save address",
    { recipientName: "Casey", line1: "1 Main Street", line2: "", city: "Springfield", region: "IL", postalCode: "62701", countryCode: "US" });
  await casey.submit("/products/ceramic-mug", "Add to cart", { quantity: "2" });
  const addressId = /name="addressId"[^>]*value="([^"]+)"/.exec(await casey.read("/checkout"))?.[1];
  const { status, location } = await casey.submit("/checkout", "with Razorpay", { addressId, paymentMethod: "test_approve" });
  assert.equal(status, 303);
  const page = text(await casey.read(new URL(location, "http://shop").pathname));
  assert.match(page, /Your order is confirmed/);
  reference = /NX-[0-9A-Z]{10}/.exec(page)[0];
  // Through the outbox, the broker and the Notification Service.
  await until("the message", async () => text(await casey.read("/account/messages")).includes(reference));
});

test("only the web app and the gateway can be reached from the web app", async () => {
  const reach = async (from, host, port) =>
    (await compose("exec", "-T", from, "nc", "-z", "-w", "2", host, String(port))).code === 0;
  assert.ok(await reach("web", "gateway", 8080));
  assert.ok(await reach("gateway", "order", 8080));
  assert.ok(await reach("order", "postgres", 5432));
  for (const [from, host, port] of [["web", "order", 8080], ["web", "postgres", 5432], ["web", "rabbitmq", 5672], ["gateway", "postgres", 5432]]) {
    assert.equal(await reach(from, host, port), false, `${from} reaches ${host}`);
  }
});

const inspect = async (...names) =>
  JSON.parse((await docker(["inspect", ...(await must("ps", "-q", ...names)).trim().split("\n")])).stdout);

test("nothing is open to other computers", async () => {
  const open = (await inspect()).flatMap((c) => Object.values(c.NetworkSettings.Ports).flatMap((ports) => ports ?? []));
  assert.ok(open.length >= 5);
  for (const { HostIp } of open) assert.equal(HostIp, "127.0.0.1");
});

test("our containers can't change their files or get more rights", async () => {
  for (const { Name, HostConfig } of await inspect(...BACKEND, "web")) {
    assert.ok(HostConfig.ReadonlyRootfs, Name);
    assert.deepEqual(HostConfig.CapDrop, ["ALL"], Name);
    assert.deepEqual(HostConfig.SecurityOpt, ["no-new-privileges:true"], Name);
  }
});

test("no service has an account that may change tables", async () => {
  for (const name of BACKEND) assert.doesNotMatch(await must("exec", "-T", name, "env"), /MIGRATION|_owner/);
});

test("everything stops when told to, and what people did is still there afterwards", async () => {
  const names = [...BACKEND, "web"];
  const ids = (await must("ps", "-q", ...names)).trim().split("\n");
  await must("stop");
  for (const { Name, State } of JSON.parse((await docker(["inspect", ...ids])).stdout)) {
    assert.ok([0, 143].includes(State.ExitCode), `${Name} ended with ${State.ExitCode}`); // 137: it had to be killed
  }
  await must("down"); // the containers are gone, the volumes stay
  await up();
  const casey = browser();
  await casey.signIn("casey");
  await until("the order", async () => (await casey.read("/orders")).includes(reference));
});
