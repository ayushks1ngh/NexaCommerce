import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { startTestService } from "@nexacommerce/service-kit/testing";
import { buildApp, type Limits } from "../src/app.js";
import { SERVICES, type ServiceName } from "../src/services.js";

export type Seen = { service: ServiceName; method: string; url: string; headers: IncomingHttpHeaders; body: string };
type Answer = (req: IncomingMessage, res: ServerResponse) => void;

/** Stands in for all services, and notes what gets through to which. */
export async function startServices() {
  const seen: Seen[] = [];
  const stand = {
    seen,
    origins: {} as Record<ServiceName, string>,
    answer: ((_, res) => res.setHeader("content-type", "application/json").end("{}")) as Answer,
    stop: () => servers.forEach((s) => (s.close(), s.closeAllConnections())),
  };
  const servers = await Promise.all(
    SERVICES.map(async (service) => {
      const server = createServer((req, res) => {
        let body = "";
        req.on("data", (d) => (body += d));
        req.on("end", () => {
          seen.push({ service, method: req.method!, url: req.url!, headers: req.headers, body });
          stand.answer(req, res);
        });
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      stand.origins[service] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      return server;
    }),
  );
  return stand;
}

const GENEROUS: Limits = { perMinute: 1e6, unlimited: [], timeoutMs: 1000, slowTimeoutMs: 2000 };

export async function startGateway(services: Record<ServiceName, string>, limits: Partial<Limits> = {}) {
  const s = await startTestService((options) => buildApp({ ...options, services, limits: { ...GENEROUS, ...limits } }));
  await s.app.listen({ port: 0, host: "127.0.0.1" });
  const port = (s.app.server.address() as AddressInfo).port;

  /** Over the network, with the address exactly as written. */
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer) =>
    new Promise<{ status: number; headers: IncomingHttpHeaders; text: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, method, path, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
      });
      req.on("error", reject);
      req.end(body);
    });
  /** Bytes on a socket, for what no HTTP client would send. Resolves with the first line. */
  const raw = (bytes: string) =>
    new Promise<string>((resolve, reject) => {
      const socket = connect(port, "127.0.0.1", () => socket.write(bytes));
      socket.once("data", (d) => (resolve(String(d).split("\r\n")[0]!), socket.destroy()));
      socket.on("error", reject);
    });
  return { ...s, port, send, raw };
}
