import { createDatabase } from "@arf-os/db";
import { processNextPendingEvent } from "@arf-os/event-bus";
import { processSignalReceivedEvent, type ProcessSignalPayload } from "./process-signal.js";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? 2000);

const { db } = createDatabase(DATABASE_URL);

let stopping = false;
process.on("SIGTERM", () => {
  stopping = true;
});
process.on("SIGINT", () => {
  stopping = true;
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * No Redis/BullMQ in this environment (see @arf-os/event-bus's README)
 * -- a fixed-interval poll of the outbox instead of blocking on a
 * broker. Drains back-to-back without sleeping whenever an event was
 * actually processed (there may be more queued), and only sleeps when
 * the queue is genuinely empty or the last attempt failed (a small
 * backoff before retrying, so a permanently-broken event doesn't spin
 * the process at full CPU).
 */
async function pollLoop(): Promise<void> {
  while (!stopping) {
    const result = await processNextPendingEvent(db, "forward_signal.received", async (event, tx) => {
      await processSignalReceivedEvent(tx, event.payload as ProcessSignalPayload);
    });

    if (result.error) {
      console.error("[worker-forward] failed to process event", result.eventId, result.error);
      await sleep(POLL_INTERVAL_MS);
    } else if (result.processed) {
      console.log("[worker-forward] processed event", result.eventId);
    } else {
      await sleep(POLL_INTERVAL_MS);
    }
  }
}

pollLoop().catch((error: unknown) => {
  console.error("[worker-forward] poll loop crashed", error);
  process.exit(1);
});
