# ADR-013: How the parts are packaged

- **Status:** ACCEPTED; implemented in `services/Dockerfile`, `apps/web/Dockerfile` and
  `infrastructure/local/shop.yaml`
- **Date:** 2027-01-02

## Context

To see the whole shop, eight programs had to be set up and started by hand, each with its own
`.env`. And a deployment (Phase 14) needs something that runs there exactly as it was tested.

## Decision

One image for each part that runs, built without any settings. The same image works on a developer's
computer, in the tests and later in the cloud; only the environment differs.

| Question | Choice | Because |
|---|---|---|
| One Dockerfile for each service? | One for all seven on Fastify, with `SERVICE` as the argument. The web app has its own | They are built the same way. Seven copies would drift apart. It still makes seven images |
| Base image | `node:22` on Alpine | Small, and still has a shell to look around with. Distroless has less in it, but no version names to follow, and is harder to examine while learning |
| Which version exactly? | Version and digest, in every `FROM` and in Compose | The same base every time. A name alone can point to something else tomorrow |
| Security fixes for the base | `apk upgrade` at the end of each build | The newest Node image had a serious flaw in BusyBox with a fix already published. The price: two builds of the same commit can differ in system packages |
| What gets into a build | `.dockerignore` names what may, and everything else stays out | A new `.env` or note is left out without anybody thinking of it |
| What is in an image | The compiled program and its packages. No npm, compiler, tests or source | Less to attack, less to update |
| Install scripts of packages | Not run | That is how a stolen package would start its work |
| Rights | User 1000, files belong to root. Locally also: read-only, no capabilities | Who breaks in can't change the program |
| Port | 8080 for all services, 3000 for the web app | Each has its own address in a network, so nobody has to remember six numbers |
| Changing tables | The same image with another command, which runs once before the service starts | Only it gets the account that may change tables. And a service never starts on old tables |
| Is it healthy? | `/health/ready`, asked by the image itself | Compose waits for it. A cloud platform brings its own check and should use the same address |

### The local shop

`shop.yaml` adds our containers to the `compose.yaml` that development already uses, with the same
data. Three networks say who can reach whom:

| Network | Who is in it |
|---|---|
| `edge` | web app, gateway |
| `private` | gateway, services |
| `default` | services, PostgreSQL, RabbitMQ |

So the web app can't get to a service or a database, and the gateway can't get to a database. All
ports are bound to this computer. Without an Auth0 tenant it starts too, with the public catalog only.

## How it is tested

`npm run test:containers` (also in CI) looks at what is in the images, and then starts the whole shop
under another name: a customer signs in at a stand-in for Auth0, orders, and gets a message. It checks
the networks and rights, stops everything, deletes the containers, starts again, and finds the order.
`infrastructure/test/scan.sh` looks for known vulnerabilities and secrets.

## Consequences

- The scan can fail without any change of ours, because a flaw became known. That is its job. The
  answer is a newer base image or package.
- Somebody has to raise the pinned versions. Automating that belongs to Phase 13.
- Images are built where they are used. Publishing, signing and naming them is Phase 13 too.
- While the shop runs in containers, ports 3000 and 4000 are taken. Working on one part with
  `npm run dev` is still faster, and stays the way to develop.
- The passwords and the service key in `shop.yaml` are public. It is for one computer only.

## Revisit when

A cloud is chosen (Phase 14), or images for ARM are needed: today they are for the kind of computer
that builds them.
