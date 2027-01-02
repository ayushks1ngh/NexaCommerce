# Infrastructure

Everything here is for one computer: development and tests. Needs Docker with Compose.

## The whole shop in containers

From the repository root:

```bash
docker compose -f infrastructure/local/shop.yaml up -d --build --wait
docker compose -f infrastructure/local/shop.yaml run --rm sample    # a few products, with stock
```

Then open <http://localhost:3000>. The API is at <http://localhost:4000/api/v1/products>. The first
build takes some minutes, and needs the internet.

Without an Auth0 tenant there is the catalog, but no sign-in, cart or orders. To turn that on, copy
`local/.env.example` to `local/.env`, fill it in ([guide](../docs/AUTH0_SETUP.md)), and run `up` again.

| To | Use `docker compose -f infrastructure/local/shop.yaml …` |
|---|---|
| see what runs | `ps` |
| read the log of one | `logs -f order` |
| look around in one | `exec order sh` |
| use changed code | `up -d --build --wait` |
| stop, and keep the data | `down` |
| stop, and **delete all local data**, also that of development without containers | `down -v` |

Tables are brought up to date before each service starts.

## Only the database and the broker

For working on one part with `npm run dev`:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
```

It is the same data as above. Stop the shop in containers first (`down`): it uses the same ports as
`npm run dev`, 3000 and 4000.

## Checking the images

```bash
docker compose -f infrastructure/local/shop.yaml build
npm run test:containers        # what is in them, and a whole purchase. Needs openssl
infrastructure/test/scan.sh    # known vulnerabilities, and secrets
```

The tests start a second shop under its own name, with its own data, and delete it afterwards.

## When something is wrong

| What you see | Cause |
|---|---|
| `port is already allocated` | `npm run dev` or something else uses it. Other ports: `local/.env.example` |
| `migrate-… didn't complete`, and the log says the password is wrong or the database is missing | The data is older than that service. Run `docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh`, then `up` again |
| `Sign-in is only partly configured` in the log of `web` | `local/.env` needs all four settings, or none |
| The scan fails though nothing was changed | A flaw became known. Build with `--no-cache`. If that isn't enough, raise the version named in the Dockerfiles, or of the package |

Why it is built this way: [ADR-013](../docs/DECISIONS/ADR-013-containers.md).
