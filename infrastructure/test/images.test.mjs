// What is in the images, and what isn't. Needs them built:
//   docker compose -f infrastructure/local/shop.yaml build
import assert from "node:assert/strict";
import { test } from "node:test";
import { BACKEND, docker, IMAGES, TAG } from "./docker.mjs";

// Generous: for noticing that something big got in, not for counting bytes.
// Without Node and the system, and as it is on disk.
const MAX_MB = { web: 120, default: 80 };

for (const name of IMAGES) {
  const image = `nexacommerce/${name}:${TAG}`;
  const inside = async (script) => {
    const { code, stdout, stderr } = await docker(["run", "--rm", "--network", "none", "--entrypoint", "sh", image, "-c", script]);
    assert.equal(code, 0, stderr);
    return stdout.trim();
  };

  test(`${name}: runs without rights, and says how it is`, async () => {
    const [{ Config }] = JSON.parse((await docker(["image", "inspect", image])).stdout);
    assert.equal(Config.User, "1000:1000");
    assert.ok(Config.Healthcheck?.Test?.length > 0, "no health check");
    assert.equal(Config.Cmd[0], "node", "a shell would keep the stop signal to itself");
    const limit = MAX_MB[name] ?? MAX_MB.default;
    const size = parseInt(await inside("du -sm /app"), 10);
    assert.ok(size < limit, `${size} MB, more than ${limit}`);
    // Somebody who gets in can't change the program.
    assert.equal(await inside("find /app -writable ! -type l | head"), "");
  });

  test(`${name}: has no secrets, and nothing to build or test with`, async () => {
    const [{ Config }] = JSON.parse((await docker(["image", "inspect", image])).stdout);
    const settings = Config.Env.map((line) => line.split("=")[0]);
    assert.deepEqual(settings.filter((s) => /AUTH0|SECRET|KEY|URL|PASSWORD|TOKEN/.test(s)), []);
    assert.equal(await inside("find / \\( -name '.env*' -o -name '.npmrc' -o -name '*.pem' -o -name '.git' \\) -path '/app/*' | head"), "");
    assert.equal(await inside("for c in npm npx yarn corepack tsc; do command -v $c; done; true"), "");
    assert.equal(await inside("cd /app && find . -type d | grep -E '/node_modules/(vitest|typescript|eslint|tsx|esbuild|drizzle-kit)$'; true"), "");
    // Ours, not those of packages.
    assert.equal(await inside("find /app \\( -name '*.ts' -o -name '*.test.*' -o -name 'testing.js' \\) ! -path '*/node_modules/*' | head"), "");
  });
}

for (const name of BACKEND) {
  test(`${name}: doesn't start without settings, and names them`, async () => {
    const { code, stderr } = await docker(["run", "--rm", "--network", "none", `nexacommerce/${name}:${TAG}`]);
    assert.equal(code, 1);
    assert.match(stderr, /Missing settings: .*_URL/);
  });
}
