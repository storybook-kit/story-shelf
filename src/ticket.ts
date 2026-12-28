/** Keeping a TV's ticket fresh, from the reader's side (src/ui/useShowOnTv.ts). */

export interface TvTicket {
  ticket: string;
  /** How long it opens pages, in milliseconds from now. */
  lastsMs: number;
}

/** The Worker's answer, or null when it is not a ticket. */
export function ticketOf(answer: unknown): TvTicket | null {
  const { ticket, lastsMs } = (answer ?? {}) as Record<string, unknown>;
  return typeof ticket === 'string' && ticket && typeof lastsMs === 'number' && Number.isFinite(lastsMs) && lastsMs > 0 ? { ticket, lastsMs } : null;
}

/** When to ask for the next ticket: well before this one runs out, and never in a tight loop. */
export const renewIn = (lastsMs: number): number => Math.max(5_000, lastsMs * 0.7);

const RETRY_MS = [5_000, 15_000, 30_000];

/**
 * How long to wait after the `failed`th failure in a row, with `left` milliseconds on the ticket the
 * TV holds; null to give up. A device that wakes with its ticket run out still gets every retry.
 */
export function retryIn(failed: number, left: number): number | null {
  if (failed > RETRY_MS.length && left <= 0) return null;
  return RETRY_MS[Math.min(failed, RETRY_MS.length) - 1]!;
}
