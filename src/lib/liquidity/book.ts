import type { BookDepth } from "@/lib/liquidity/types";

export type BookLevel = { px: number; sz: number };

export type TopOfBook = {
  mid: number;
  spreadBps: number;
  book: BookDepth;
};

function sideNotional(levels: BookLevel[]): number {
  let usd = 0;
  for (const level of levels) usd += level.px * level.sz;
  return usd;
}

/**
 * Spread and resting notional from one public book snapshot.
 * Bids and asks are sorted here. A crossed book or an empty side returns null.
 */
export function topOfBook(bidsIn: BookLevel[], asksIn: BookLevel[]): TopOfBook | null {
  const bids = bidsIn.filter((l) => l.px > 0 && l.sz > 0).sort((a, b) => b.px - a.px);
  const asks = asksIn.filter((l) => l.px > 0 && l.sz > 0).sort((a, b) => a.px - b.px);
  if (bids.length === 0 || asks.length === 0) return null;
  const bestBid = bids[0]!.px;
  const bestAsk = asks[0]!.px;
  if (bestAsk < bestBid) return null;
  const mid = (bestBid + bestAsk) / 2;
  if (!(mid > 0)) return null;
  const worstBid = bids[bids.length - 1]!.px;
  const worstAsk = asks[asks.length - 1]!.px;
  return {
    mid,
    spreadBps: ((bestAsk - bestBid) / mid) * 10_000,
    book: {
      bidUsd: sideNotional(bids),
      askUsd: sideNotional(asks),
      bidLevels: bids.length,
      askLevels: asks.length,
      reachBps: (Math.max(mid - worstBid, worstAsk - mid) / mid) * 10_000,
    },
  };
}

export function parseLevels(raw: unknown): BookLevel[] {
  if (!Array.isArray(raw)) return [];
  const out: BookLevel[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const px = Number((row as { px?: unknown }).px);
    const sz = Number((row as { sz?: unknown }).sz);
    if (Number.isFinite(px) && Number.isFinite(sz) && px > 0 && sz > 0) {
      out.push({ px, sz });
    }
  }
  return out;
}

/** Hyperliquid `l2Book` body: `{ levels: [bids, asks] }`. */
export function parseL2Book(raw: unknown): TopOfBook | null {
  if (!raw || typeof raw !== "object") return null;
  const levels = (raw as { levels?: unknown }).levels;
  if (!Array.isArray(levels) || levels.length < 2) return null;
  return topOfBook(parseLevels(levels[0]), parseLevels(levels[1]));
}
