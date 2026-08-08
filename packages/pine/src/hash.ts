import { createHash } from "node:crypto";
import type { PineManifest } from "./manifest.js";

/**
 * CLAUDE.md section 12's "Source hash helpers." Identical hashing scheme
 * to @arf-os/agent-runtime's prompt content hash (src/prompts.ts):
 * sha256 of the exact bytes, prefixed so the algorithm is
 * self-describing in storage and never ambiguous later.
 */
export function hashPineSource(source: string): string {
  return `sha256:${createHash("sha256").update(source, "utf8").digest("hex")}`;
}

/**
 * Deep, key-sorted JSON serialisation. A plain JSON.stringify array
 * replacer only allowlists one flat set of keys at every nesting level,
 * which would silently drop nested fields (e.g. manifest.segment's own
 * keys) — this instead sorts object keys recursively so nested content
 * is always included and two logically-identical manifests always
 * produce byte-identical output regardless of construction order.
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, val]) => `${JSON.stringify(key)}:${canonicalJson(val)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Manifests are hashed from their canonical JSON form (stable key order)
 * so two logically-identical manifests always hash identically
 * regardless of how the object was constructed.
 */
export function hashPineManifest(manifest: PineManifest): string {
  return `sha256:${createHash("sha256").update(canonicalJson(manifest), "utf8").digest("hex")}`;
}
