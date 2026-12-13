/** Pull the fields the liquidity panel needs out of upstream JSON. */

export function hypeUsdcCoin(meta: unknown): string | null {
  if (!meta || typeof meta !== "object") return null;
  const tokens = (meta as { tokens?: unknown }).tokens;
  const universe = (meta as { universe?: unknown }).universe;
  if (!Array.isArray(tokens) || !Array.isArray(universe)) return null;
  const byIndex = new Map<number, string>();
  for (const token of tokens) {
    if (!token || typeof token !== "object") continue;
    const index = (token as { index?: unknown }).index;
    const name = (token as { name?: unknown }).name;
    if (typeof index === "number" && typeof name === "string") byIndex.set(index, name);
  }
  for (const pair of universe) {
    if (!pair || typeof pair !== "object") continue;
    const ids = (pair as { tokens?: unknown }).tokens;
    const name = (pair as { name?: unknown }).name;
    if (!Array.isArray(ids) || ids.length < 2 || typeof name !== "string") continue;
    const base = byIndex.get(ids[0] as number);
    const quote = byIndex.get(ids[1] as number);
    if (base === "HYPE" && quote === "USDC") return name;
  }
  return null;
}

function nodeCount(row: Record<string, unknown>): number | null {
  const direct = Number(row.node_count);
  if (Number.isFinite(direct) && direct >= 0) return direct;
  const parts = ["clearnet_nodes", "tor_nodes", "clearnet_tor_nodes", "unannounced_nodes"].map((key) =>
    Number(row[key]),
  );
  if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts.reduce((sum, n) => sum + n, 0);
  }
  return null;
}

function addedMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Newest public-graph snapshot. The `/latest` record sometimes comes back as an
 * older day, so callers pass the 1y series and this keeps the max `added`.
 */
export function newestLightning(raw: unknown): {
  capacitySats: number;
  nodes: number | null;
  channels: number | null;
  added: string;
  at: number;
} | null {
  const rows: unknown[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { latest?: unknown }).latest)
      ? ((raw as { latest: unknown[] }).latest)
      : raw && typeof raw === "object" && (raw as { latest?: unknown }).latest
        ? [(raw as { latest: unknown }).latest]
        : raw && typeof raw === "object"
          ? [raw]
          : [];
  let best: {
    capacitySats: number;
    nodes: number | null;
    channels: number | null;
    added: string;
    at: number;
  } | null = null;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const at = addedMs((row as { added?: unknown }).added);
    const capacitySats = Number((row as { total_capacity?: unknown }).total_capacity);
    const nodes = nodeCount(row as Record<string, unknown>);
    const channels = Number((row as { channel_count?: unknown }).channel_count);
    if (at == null || !Number.isFinite(capacitySats) || capacitySats < 0) continue;
    if (best && at <= best.at) continue;
    best = {
      capacitySats,
      nodes: Number.isFinite(nodes) && nodes >= 0 ? nodes : null,
      channels: Number.isFinite(channels) && channels >= 0 ? channels : null,
      added: new Date(at).toISOString(),
      at,
    };
  }
  return best;
}

export function parsePerpStock(raw: unknown): { oiUsd: number; dayNtlUsd: number } | null {
  if (!Array.isArray(raw) || raw.length < 2 || !Array.isArray(raw[1])) return null;
  let oiUsd = 0;
  let dayNtlUsd = 0;
  let markets = 0;
  for (const ctx of raw[1]) {
    if (!ctx || typeof ctx !== "object") continue;
    const mark = Number((ctx as { markPx?: unknown }).markPx);
    const oi = Number((ctx as { openInterest?: unknown }).openInterest);
    const day = Number((ctx as { dayNtlVlm?: unknown }).dayNtlVlm);
    if (Number.isFinite(mark) && mark > 0 && Number.isFinite(oi) && oi >= 0) {
      oiUsd += oi * mark;
      markets += 1;
    }
    if (Number.isFinite(day) && day >= 0) dayNtlUsd += day;
  }
  if (markets === 0) return null;
  return { oiUsd, dayNtlUsd };
}

const HLP_NAME = "Hyperliquidity Provider (HLP)";

/** Latest account value from a vaultDetails body. Requires the HLP name. */
export function parseHlpEquity(raw: unknown): { usd: number; at: number } | null {
  if (!raw || typeof raw !== "object") return null;
  if ((raw as { name?: unknown }).name !== HLP_NAME) return null;
  const portfolio = (raw as { portfolio?: unknown }).portfolio;
  if (!Array.isArray(portfolio)) return null;
  let day: { usd: number; at: number } | null = null;
  let newest: { usd: number; at: number } | null = null;
  for (const entry of portfolio) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const window = entry[0];
    const body = entry[1];
    if (typeof window !== "string" || !body || typeof body !== "object") continue;
    const history = (body as { accountValueHistory?: unknown }).accountValueHistory;
    if (!Array.isArray(history) || history.length === 0) continue;
    const last = history[history.length - 1];
    if (!Array.isArray(last) || last.length < 2) continue;
    const at = Number(last[0]);
    const usd = Number(last[1]);
    if (!Number.isFinite(at) || !Number.isFinite(usd) || usd < 0) continue;
    const point = { usd, at };
    if (newest == null || at > newest.at) newest = point;
    if (window === "day") day = point;
  }
  return day ?? newest;
}

export function parseChainTvl(raw: unknown, llamaChain: string): number | null {
  if (!Array.isArray(raw)) return null;
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    if ((row as { name?: unknown }).name !== llamaChain) continue;
    const tvl = (row as { tvl?: unknown }).tvl;
    if (typeof tvl === "number" && Number.isFinite(tvl) && tvl >= 0) return tvl;
  }
  return null;
}
