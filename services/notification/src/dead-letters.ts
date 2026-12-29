// npm run dead-letters -- list | retry [id] | drop <id>
import { required } from "@nexacommerce/service-kit";
import { connectBroker, readDeadLetters } from "@nexacommerce/service-kit/messaging";

const [what, id] = process.argv.slice(2);
if (!(what === "list" || what === "retry" || what === "drop") || (what === "drop" && !id)) {
  console.error("Use: list | retry [id] | drop <id>");
  process.exit(2);
}
const quiet = () => {};
const broker = connectBroker(required(process.env, ["BROKER_URL"])[0]!, "dead-letters", { info: quiet, warn: quiet, error: quiet });
for (let i = 0; i < 50 && !broker.connected; i++) await new Promise((resolve) => setTimeout(resolve, 100));
if (!broker.connected) {
  console.error("The broker can't be reached. Check BROKER_URL.");
  process.exit(1);
}
const found = await readDeadLetters(broker, "notification.orders", what, id);
for (const d of found) console.log(d.since ?? "unknown time", d.id, d.type, d.reason);
console.log(`${found.length} ${{ list: "put aside", retry: "sent again", drop: "deleted" }[what]}`);
await broker.close();
