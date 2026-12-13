import type { ChainId } from "@/lib/chains/types";
import type { LiquidityForm, LiquidityRow } from "@/lib/liquidity/types";

/** DefiLlama's chain name for the de-duplicated total and for per-protocol chain TVL. */
export const LLAMA_CHAIN: Record<ChainId, string> = {
  btc: "Bitcoin",
  eth: "Ethereum",
  sol: "Solana",
  hype: "Hyperliquid L1",
};

type VenueSpec = {
  name: string;
  form: LiquidityForm;
  note: string;
};

/**
 * Named listings only. Category sums from this feed over-count, so the panel
 * shows these protocols one by one and keeps DefiLlama's chain total separate.
 */
export const VENUE_ALLOWLIST: Record<ChainId, VenueSpec[]> = {
  btc: [
    {
      name: "WBTC",
      form: "bridge",
      note: "DefiLlama files this figure under Bitcoin. It is custodian-reported wrapped BTC, separate from the public Lightning graph.",
    },
  ],
  eth: [
    {
      name: "Curve DEX",
      form: "pools",
      note: "Curve's reported value locked on Ethereum.",
    },
    {
      name: "Uniswap V4",
      form: "pools",
      note: "Uniswap v4's reported value locked on Ethereum.",
    },
    {
      name: "Uniswap V3",
      form: "pools",
      note: "Uniswap v3's reported value locked on Ethereum.",
    },
    {
      name: "Aave V3",
      form: "lending",
      note: "Aave v3's reported supplied value on Ethereum. DefiLlama's borrowed field is a different number and is left out.",
    },
    {
      name: "Lido Liquid Staking",
      form: "liquid-staking",
      note: "Lido's reported liquid staking value on Ethereum.",
    },
  ],
  sol: [
    {
      name: "Raydium AMM",
      form: "pools",
      note: "Raydium AMM's reported value locked on Solana.",
    },
    {
      name: "Kamino Lend",
      form: "lending",
      note: "Kamino Lend's reported supplied value on Solana.",
    },
    {
      name: "Jito Liquid Staking",
      form: "liquid-staking",
      note: "Jito's reported liquid staking value on Solana.",
    },
    {
      name: "Jupiter Perpetual Exchange",
      form: "derivatives",
      note: "Jupiter Perps' reported value on Solana.",
    },
  ],
  hype: [
    {
      name: "Hyperliquid Spot Orderbook",
      form: "book",
      note: "DefiLlama's reported value for the spot order book listing. The live book rows above are the top price levels only.",
    },
    {
      name: "Hyperliquid Earn",
      form: "lending",
      note: "DefiLlama's reported supplied value for Hyperliquid Earn.",
    },
    {
      name: "Kinetiq kHYPE",
      form: "liquid-staking",
      note: "Kinetiq's reported kHYPE value on Hyperliquid L1.",
    },
    {
      name: "Hyperliquid Bridge",
      form: "bridge",
      note: "DefiLlama's reported balance for the Hyperliquid bridge.",
    },
  ],
};

export type ProtocolTvl = {
  name: string;
  chainTvls?: Record<string, unknown>;
};

export function venueRows(chain: ChainId, protocols: ProtocolTvl[]): LiquidityRow[] {
  const llamaChain = LLAMA_CHAIN[chain];
  const byName = new Map<string, number>();
  for (const protocol of protocols) {
    const raw = protocol.chainTvls?.[llamaChain];
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      byName.set(protocol.name, raw);
    }
  }
  const rows: LiquidityRow[] = [];
  for (const spec of VENUE_ALLOWLIST[chain]) {
    const value = byName.get(spec.name);
    if (value == null) continue;
    rows.push({
      id: `venue:${spec.name}`,
      form: spec.form,
      label: spec.name,
      value,
      unit: "usd",
      source: "DefiLlama",
      note: spec.note,
    });
  }
  return rows;
}

export function chainTotalRow(chain: ChainId, tvlUsd: number | null): LiquidityRow | null {
  if (tvlUsd == null || !Number.isFinite(tvlUsd) || tvlUsd < 0) return null;
  return {
    id: "chain-tvl",
    form: "chain-tvl",
    label: `${LLAMA_CHAIN[chain]} total`,
    value: tvlUsd,
    unit: "usd",
    source: "DefiLlama",
    note: "DefiLlama's de-duplicated total for the chain. Named protocols above are single listings. They overlap, so they are a lineup beside this total.",
  };
}
