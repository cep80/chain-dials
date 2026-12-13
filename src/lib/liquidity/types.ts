import type { ChainId } from "@/lib/chains/types";

/** A form of liquidity. Rows in one form are the same kind of reading. */
export type LiquidityForm =
  | "book"
  | "open-interest"
  | "turnover"
  | "vault"
  | "pools"
  | "lending"
  | "liquid-staking"
  | "derivatives"
  | "bridge"
  | "lightning"
  | "chain-tvl";

export const FORM_ORDER: LiquidityForm[] = [
  "book",
  "open-interest",
  "turnover",
  "vault",
  "pools",
  "lending",
  "liquid-staking",
  "derivatives",
  "bridge",
  "lightning",
  "chain-tvl",
];

export const FORM_LABEL: Record<LiquidityForm, string> = {
  book: "Resting book",
  "open-interest": "Open interest",
  turnover: "Turnover",
  vault: "Protocol vault",
  pools: "Pools",
  lending: "Lending",
  "liquid-staking": "Liquid staking",
  derivatives: "Derivatives",
  bridge: "Bridge custody",
  lightning: "Lightning",
  "chain-tvl": "Reported total",
};

export type LiquidityUnit = "usd" | "btc" | "bps" | "count";

export type BookDepth = {
  bidUsd: number;
  askUsd: number;
  bidLevels: number;
  askLevels: number;
  /** Farther of the two sides, best mid to the last returned level. */
  reachBps: number;
};

export type LiquidityRow = {
  id: string;
  form: LiquidityForm;
  label: string;
  value: number;
  unit: LiquidityUnit;
  source: string;
  note: string;
  book?: BookDepth;
};

export type LiquidityReport = {
  chain: ChainId;
  asOf: number;
  rows: LiquidityRow[];
  errors: string[];
};
