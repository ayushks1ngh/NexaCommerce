import { connect, type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage, type RecoveringChannelModel } from "amqplib";
import { isEvent, type Event } from "./events.js";
import { describe } from "./problem.js";

// Events through RabbitMQ. An event can arrive twice, late, or after a newer one, and
// receivers must cope with that. It is not lost: the sender waits until the broker has
// stored it, and the broker keeps it until the receiver is done.
//
// Queues, retries and permissions are set up outside the services
// (infrastructure/local/broker.json). See ADR-011.

export * from "./events.js";

type Write = (details: object, message: string) => void;
export type BrokerLog = { info: Write; warn: Write; error: Write };

const EXCHANGE = "nexa.events";
const TIMEOUT_MS = 5000;

/** The broker's address, as from a setting. */
export function checkBrokerUrl(url: string): string {
  // Without repeating it: it has the password.
  if (!/^amqps?:\/\/[^/]+(\/|$)/.test(url) || !URL.canParse(url)) throw new Error("BROKER_URL must look like amqp://name:password@host:5672/place");
  return url;
}

export type Broker = ReturnType<typeof connectBroker>;
/** Connects in the background, and again whenever the connection is lost. */
export function connectBroker(url: string, name: string, log: BrokerLog) {
  // For each new connection. Whatever is set up here ends with the connection.
  const setups = new Set<(connection: ChannelModel) => Promise<void>>();
  let current: ChannelModel | undefined;
  let stopped = false;

  const connection: Promise<RecoveringChannelModel> = connect(checkBrokerUrl(url), {
    timeout: TIMEOUT_MS,
    clientProperties: { connection_name: name },
    recovery: {
      waitForConnect: false,
      initialDelay: 200,
      maxDelay: 10_000,
      setup: async (model: ChannelModel) => {
        for (const setup of setups) await setup(model);
      },
    },
  });
  void connection.then((c) => {
    c.on("connect", (model) => {
      current = model;
      log.info({}, "broker connected");
    });
    c.on("disconnect", () => {
      current = undefined;
      if (!stopped) log.warn({}, "broker connection lost");
    });
    c.on("connect-failed", (error) => log.warn({ failure: describe(error) }, "broker can't be reached"));
    c.on("error", () => {}); // "disconnect" follows
  });

  return {
    log,
    get connected() {
      return current !== undefined;
    },
    /** The connection as it is now. Doesn't wait for one. */
    connection(): ChannelModel {
      if (!current) throw new Error("The broker isn't connected");
      return current;
    },
    /** Do this now, and after each time the connection was lost. */
    async always(setup: (connection: ChannelModel) => Promise<void>) {
      setups.add(setup);
      if (current) await setup(current);
      return () => setups.delete(setup);
    },
    async close() {
      stopped = true;
      current = undefined;
      await (await connection).close();
    },
  };
}

const inTime = <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("The broker didn't answer in time")), TIMEOUT_MS)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

/** Sends events. Resolves with the IDs of those that are safe in at least one queue. */
export function publisher(broker: Broker) {
  let open: { on: ChannelModel; channel: ConfirmChannel; unroutable: Set<string> } | undefined;

  async function channelNow() {
    const on = broker.connection();
    if (open?.on === on) return open;
    const channel = await on.createConfirmChannel();
    const mine = { on, channel, unroutable: new Set<string>() };
    channel.on("return", (message) => mine.unroutable.add(String(message.properties.messageId)));
    channel.on("error", () => {}); // "close" follows
    channel.on("close", () => {
      if (open === mine) open = undefined;
    });
    return (open = mine);
  }

  return {
    async publish(events: Event[]): Promise<string[]> {
      return inTime((async () => {
        const { channel, unroutable } = await channelNow();
        const taken = await Promise.all(
          events.map((event) => new Promise<boolean>((resolve) => {
            channel.publish(EXCHANGE, event.type, Buffer.from(JSON.stringify(event)), {
              // Survives a restart of the broker, and comes back if no queue wants it.
              persistent: true, mandatory: true,
              messageId: event.id, type: event.type, contentType: "application/cloudevents+json",
            }, (error) => resolve(!error));
          })),
        );
        // A message that comes back does so before it is confirmed.
        const sent = events.filter((event, i) => taken[i] && !unroutable.has(event.id)).map((e) => e.id);
        for (const { id, type } of events) {
          if (unroutable.delete(id)) broker.log.error({ event: id, type }, "no queue takes this event");
        }
        return sent;
      })());
    },
  };
}

type Receiver = {
  /** Must be safe to repeat: the same event can come again. */
  handle: (event: Event) => Promise<void>;
  /** Resolves when the service can do its work, as for its health check. */
  ready: () => Promise<unknown>;
  log: BrokerLog;
};

/**
 * Receive from a queue. When `handle` fails, the event comes again later. After
 * several failures the broker puts it aside, in the queue "….dead", so that one bad
 * event doesn't hold up the rest. While the service itself can't work, nothing is
 * put aside.
 */
export function consume(broker: Broker, queue: string, { handle, ready, log }: Receiver) {
  const busy = new Set<Promise<void>>();
  let active: { channel: Channel; tag: string } | undefined;
  let stopped = false;

  async function receive(channel: Channel, message: ConsumeMessage) {
    const event = parse(message);
    const about = { event: String(message.properties.messageId ?? "unknown"), type: message.fields.routingKey };
    let answer = () => channel.ack(message);
    if (!event) {
      log.error(about, "event isn't as agreed, put aside");
      answer = () => channel.reject(message, false);
    } else {
      try {
        await handle(event);
      } catch (error) {
        const working = await ready().then(() => true, () => false);
        log.warn({ ...about, failure: describe(error), working }, "event not handled, will be repeated");
        // Only a rejected event is counted as failed; one that is handed back isn't.
        answer = () => (working ? channel.reject(message, true) : channel.nack(message, false, true));
      }
    }
    try {
      answer();
    } catch {
      // The connection is gone. The broker delivers the event again.
    }
  }

  const listening = broker.always(async (connection) => {
    if (stopped) return;
    const channel = await connection.createChannel();
    // If only this channel breaks, begin again with a new connection.
    const again = () => {
      if (active?.channel === channel) active = undefined;
      if (!stopped) connection.close().catch(() => {}); // already closed
    };
    channel.on("error", (error) => log.error({ failure: describe(error) }, "receiving stopped"));
    channel.on("close", again);
    await channel.prefetch(10);
    const { consumerTag } = await channel.consume(queue, (message) => {
      if (!message) return again(); // the queue was deleted
      const work = receive(channel, message);
      busy.add(work);
      void work.finally(() => busy.delete(work));
    });
    active = { channel, tag: consumerTag };
  });
  listening.catch((error) => log.error({ failure: describe(error) }, "receiving could not start"));

  return {
    /** Take nothing new, and finish what has begun. */
    async stop() {
      stopped = true;
      (await listening.catch(() => undefined))?.();
      await active?.channel.cancel(active.tag).catch(() => {});
      await Promise.all(busy);
    },
  };
}

function parse(message: ConsumeMessage | { content: Buffer }): Event | undefined {
  try {
    const value: unknown = JSON.parse(message.content.toString("utf8"));
    return isEvent(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** How many events were put aside. */
export async function countDeadLetters(broker: Broker, queue: string): Promise<number> {
  const channel = await broker.connection().createChannel();
  channel.on("error", () => {});
  try {
    return (await inTime(channel.checkQueue(`${queue}.dead`))).messageCount;
  } finally {
    await channel.close().catch(() => {});
  }
}

export type DeadLetter = { id: string; type: string; reason: string; since: string | null };
/**
 * The events that were put aside. "retry" sends them to the queue once more, "drop"
 * deletes them, each for one ID or for all. Without the content: it is about people.
 */
export async function readDeadLetters(broker: Broker, queue: string, what: "list" | "retry" | "drop", only?: string): Promise<DeadLetter[]> {
  const channel = await broker.connection().createConfirmChannel();
  channel.on("error", () => {});
  const [exchange, ...rest] = queue.split(".");
  const found: DeadLetter[] = [];
  try {
    // What isn't confirmed goes back to the queue when the channel closes.
    for (let message; (message = await channel.get(`${queue}.dead`)); ) {
      const { messageId, headers } = message.properties;
      const id = String(messageId ?? "unknown");
      if (only !== undefined && id !== only) continue;
      const death = headers?.["x-death"]?.[0];
      const seconds = (death?.time as { value?: number } | undefined)?.value;
      if (what === "retry") {
        channel.publish(exchange!, rest.join("."), message.content, { persistent: true, mandatory: true, messageId, type: message.properties.type });
        await inTime(channel.waitForConfirms());
      }
      if (what !== "list") channel.ack(message);
      found.push({
        id, type: String(message.properties.type ?? "unknown"), reason: String(death?.reason ?? "unknown"),
        since: seconds ? new Date(seconds * 1000).toISOString() : null,
      });
    }
  } finally {
    await channel.close();
  }
  return found;
}
