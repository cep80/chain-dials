import { getChain } from "@/lib/chains/registry";
import type { ChainId } from "@/lib/chains/types";
import { formatInteger } from "@/lib/format";
import type { TopOfBook } from "@/lib/liquidity/book";
import {
  FORM_ORDER,
  type LiquidityReport,
  type LiquidityRow,
} from "@/lib/liquidity/types";
import { chainTotalRow, venueRows, type ProtocolTvl } from "@/lib/liquidity/venues";

export type AssembleInput = {
  chain: ChainId;
  asOf: number;
  perp: TopOfBook | null;
  spot: TopOfBook | null;
  vaultUsd: number | null;
  perpStock: { oiUsd: number; dayNtlUsd: number } | null;
  lightning: {
    capacitySats: number;
    nodes: number | null;
    channels: number | null;
    added?: string | null;
  } | null;
  chainTvlUsd: number | null;
  protocols: ProtocolTvl[];
};

function lightningNote(ln: {
  nodes: number | null;
  channels: number | null;
  added?: string | null;
}): string {
  const parts: string[] = [];
  if (ln.nodes != null) parts.push(`${formatInteger(ln.nodes)} public nodes`);
  if (ln.channels != null) parts.push(`${formatInteger(ln.channels)} public channels`);
  const counts = parts.length
    ? `${parts.join(" and ")} on mempool.space's public graph.`
    : "mempool.space's public graph.";
  const added = ln.added ? Date.parse(ln.added) : NaN;
  if (!Number.isFinite(added)) return counts;
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(added);
  return `${counts} Snapshot time ${when}.`;
}

function bookRow(id: string, label: string, book: TopOfBook, note: string): LiquidityRow {
  return {
    id,
    form: "book",
    label,
    value: book.spreadBps,
    unit: "bps",
    source: "Hyperliquid",
    note,
    book: book.book,
  };
}

export function assembleLiquidity(input: AssembleInput): LiquidityReport {
  const chain = getChain(input.chain);
  const rows: LiquidityRow[] = [];

  if (input.perp) {
    rows.push(
      bookRow(
        "perp-book",
        `Hyperliquid ${chain.ticker} perp`,
        input.perp,
        "Top of the public perp book. The value is the spread: best ask minus best bid, divided by the mid.",
      ),
    );
  }
  if (input.spot) {
    rows.push(
      bookRow(
        "spot-book",
        "HYPE/USDC spot",
        input.spot,
        "Top of the public HYPE/USDC book. The value is the spread.",
      ),
    );
  }
  if (input.perpStock) {
    rows.push({
      id: "open-interest",
      form: "open-interest",
      label: "Perp open interest",
      value: input.perpStock.oiUsd,
      unit: "usd",
      source: "Hyperliquid",
      note: "Sum of open interest times mark across Hyperliquid's perp list.",
    });
    rows.push({
      id: "turnover",
      form: "turnover",
      label: "24h perp notional",
      value: input.perpStock.dayNtlUsd,
      unit: "usd",
      source: "Hyperliquid",
      note: "Sum of day notional across that same perp list. Turnover is a flow. The other rows are stocks.",
    });
  }
  if (input.vaultUsd != null) {
    rows.push({
      id: "hlp",
      form: "vault",
      label: "HLP",
      value: input.vaultUsd,
      unit: "usd",
      source: "Hyperliquid",
      note: "Latest account value in the day window. Deposits and withdrawals move it along with trading. The lock is 4 days after the latest deposit.",
    });
  }
  if (input.lightning) {
    rows.push({
      id: "lightning",
      form: "lightning",
      label: "Public capacity",
      value: input.lightning.capacitySats / 1e8,
      unit: "btc",
      source: "mempool.space",
      note: lightningNote(input.lightning),
    });
  }

  rows.push(...venueRows(input.chain, input.protocols));
  const total = chainTotalRow(input.chain, input.chainTvlUsd);
  if (total) rows.push(total);

  rows.sort((a, b) => {
    const order = FORM_ORDER.indexOf(a.form) - FORM_ORDER.indexOf(b.form);
    return order;
  });

  return { chain: input.chain, asOf: input.asOf, rows, errors: [] };
}
