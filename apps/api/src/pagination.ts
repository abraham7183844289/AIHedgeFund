import { z } from "zod";

/** CLAUDE.md section 17.2: "Use cursor pagination for large collections." IDs are UUIDv7 (CLAUDE.md 7.2), so they sort chronologically -- `id > cursor` is a correct, index-friendly cursor without a separate sequence column. */
export const PaginationQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export interface Page<T extends { id: string }> {
  items: T[];
  nextCursor: string | null;
}

/** Fetches limit+1 rows and trims the extra one to know whether a next page exists, without a separate count query. */
export function toPage<T extends { id: string }>(rows: T[], limit: number): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]!.id : null };
}
