# Phase 11 Learning Record — Docker

- **Phase status:** COMPLETE. Signing in with a real Auth0 tenant is open, as for Phases 2 to 7, 9 and 10.
- **Last reviewed:** 2027-01-02
- **Related:** ADR-013, `infrastructure/README.md`

## Concepts

- **Image and container** — the image is the recipe's result and never changes. A container is one
  run of it, and can be thrown away.
- **Layers** — each instruction adds one, and they are reused until something before them changes.
  So the list of packages is copied before the code.
- **Multi-stage build** — one stage has the tools, the last one only takes what they made.
- **Build context** — what is sent to the builder. What isn't in it can't leak from it.
- **Tag and digest** — a tag is a name that can move; a digest is the content itself.
- **Volume** — the only place where something outlives its container.
- **PID 1** — the first program in a container gets the stop signal. If that is a shell, the program
  never hears it, and is killed 10 seconds later.
- **Alive and ready** — "the program runs" and "it can do its work" are two questions.

## Things that went wrong, and why

- **A package was missing in the image.** npm puts most packages at the top, but a second version of
  the same one next to whoever needs it. Only the top folder had been copied.
- **RabbitMQ didn't start, but only on a busy computer.** The health check ran as root. It was faster
  than the broker and created a file that the broker then couldn't read. The check now runs as the same
  user. This was in `compose.yaml` since Phase 9.
- **The newest base image had a known flaw.** "Newest" isn't "fixed". The scan found it on the first run.
- **The size of an image depends on who you ask.** Docker reports it packed or unpacked, depending on
  its version. The test measures our files in the image instead.
- **Two services built the same image at once** and got in each other's way. Now only the service
  builds it, and the job for its tables uses it.

## Questions to be able to answer

1. Why are `package.json` and `package-lock.json` copied before the rest?
2. A secret is copied in one layer and deleted in the next. Who can still read it?
3. Why does the service not bring its tables up to date by itself when it starts?
4. What does `down` delete, and what does `down -v`?
5. Why does a service listen on `0.0.0.0` in a container, and on `127.0.0.1` without one?
6. The web app is broken into. What can be reached from there?

## Not built on purpose

Publishing and signing images, automatic updates of the base (Phase 13), limits for memory and
CPU, images for several kinds of computers (Phase 14), Kubernetes.
