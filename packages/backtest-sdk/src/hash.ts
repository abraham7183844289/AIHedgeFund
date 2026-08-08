import { createHash } from "node:crypto";

/** Same small sha256-with-prefix pattern used independently in @arf-os/pine and @arf-os/tradingview -- kept local rather than a shared dependency, since it's three lines and "source" here isn't necessarily Pine-specific. */
export function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}
