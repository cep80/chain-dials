import { getChain } from "@/lib/chains/registry";
import type { ChainId } from "@/lib/chains/types";
import { assembleLiquidity } from "@/lib/liquidity/assemble";
import { parseL2Book } from "@/lib/liquidity/book";
import {
  hypeUsdcCoin,
  parseChainTvl,
  parseHlpEquity,
  newestLightning,
  parsePerpStock,
} from "@/lib/liquidity/parse";
import type { LiquidityReport } from "@/lib/liquidity/types";
import { LLAMA_CHAIN, VENUE_ALLOWLIST, type ProtocolTvl } from "@/lib/liquidity/venues";

const INFO = "https://api.hyperliquid.xyz/info";
const LLAMA_CHAINS = "https://api.llama.fi/v2/chains";
const LLAMA_PROTOCOLS = "https://api.llama.fi/protocols";
const LIGHTNING = "https://mempool.space/api/v1/lightning/statistics/1y";
const HLP = "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303";
const LLAMA_TTL_MS = 15 * 60 * 1000;

const WANTED_NAMES = new Set(
  Object.values(VENUE_ALLOWLIST)
    .flat()
    .map((venue) => venue.name),
);
const WANTED_CHAINS = new Set(Object.values(LLAMA_CHAIN));

type LlamaSlice = {
  at: number;
  chainTvl: Map<string, number>;
  protocols: ProtocolTvl[];
};

let llamaCache: LlamaSlice | null = null;
let llamaInflight: Promise<LlamaSlice> | null = null;

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    headers: {
      accept: "application/json",
      "user-agent": "chain-dials",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function postInfo(body: unknown): Promise<unknown> {
  return getJson(INFO, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function keepProtocol(raw: unknown): ProtocolTvl | null {
  if (!raw || typeof raw !== "object") return null;
  const name = (raw as { name?: unknown }).name;
  if (typeof name !== "string" || !WANTED_NAMES.has(name)) return null;
  const chainTvls = (raw as { chainTvls?: unknown }).chainTvls;
  const kept: Record<string, number> = {};
  if (chainTvls && typeof chainTvls === "object") {
    for (const [chain, value] of Object.entries(chainTvls)) {
      if (WANTED_CHAINS.has(chain) && typeof value === "number" && Number.isFinite(value)) {
        kept[chain] = value;
      }
    }
  }
  return { name, chainTvls: kept };
}

async function fetchLlama(): Promise<LlamaSlice> {
  const [chains, protocols] = await Promise.all([
    getJson(LLAMA_CHAINS),
    getJson(LLAMA_PROTOCOLS),
  ]);
  const chainTvl = new Map<string, number>();
  if (Array.isArray(chains)) {
    for (const name of WANTED_CHAINS) {
      const tvl = parseChainTvl(chains, name);
      if (tvl != null) chainTvl.set(name, tvl);
    }
  }
  const kept: ProtocolTvl[] = [];
  if (Array.isArray(protocols)) {
    for (const row of protocols) {
      const protocol = keepProtocol(row);
      if (protocol) kept.push(protocol);
    }
  }
  return { at: Date.now(), chainTvl, protocols: kept };
}

async function llamaSlice(): Promise<LlamaSlice> {
  if (llamaCache && Date.now() - llamaCache.at < LLAMA_TTL_MS) return llamaCache;
  if (!llamaInflight) {
    llamaInflight = fetchLlama().finally(() => {
      llamaInflight = null;
    });
  }
  try {
    const next = await llamaInflight;
    llamaCache = next;
    return next;
  } catch (err) {
    if (llamaCache) return llamaCache;
    throw err;
  }
}

async function readBook(coin: string) {
  const raw = await postInfo({ type: "l2Book", coin });
  const book = parseL2Book(raw);
  if (!book) throw new Error("empty book");
  return book;
}

async function readHypeSpot() {
  const meta = await postInfo({ type: "spotMeta" });
  const coin = hypeUsdcCoin(meta);
  if (!coin) throw new Error("HYPE/USDC pair missing");
  return readBook(coin);
}

async function settle<T>(work: Promise<T>, label: string, errors: string[]): Promise<T | null> {
  try {
    return await work;
  } catch (err) {
    const message = err instanceof Error ? err.message : "failed";
    errors.push(`${label} (${message})`);
    return null;
  }
}

export async function loadLiquidity(chainId: ChainId): Promise<LiquidityReport> {
  const chain = getChain(chainId);
  const errors: string[] = [];
  const hype = chainId === "hype";

  const [perp, spot, vaultRaw, stockRaw, lightningRaw, llama] = await Promise.all([
    settle(readBook(chain.ticker), "Hyperliquid perp book", errors),
    hype ? settle(readHypeSpot(), "HYPE/USDC book", errors) : Promise.resolve(null),
    hype
      ? settle(postInfo({ type: "vaultDetails", vaultAddress: HLP }), "HLP vault", errors)
      : Promise.resolve(null),
    hype
      ? settle(postInfo({ type: "metaAndAssetCtxs" }), "Perp universe", errors)
      : Promise.resolve(null),
    chainId === "btc"
      ? settle(getJson(LIGHTNING), "Lightning graph", errors)
      : Promise.resolve(null),
    settle(llamaSlice(), "DefiLlama", errors),
  ]);

  const vault = vaultRaw ? parseHlpEquity(vaultRaw) : null;
  if (hype && vaultRaw && !vault) errors.push("HLP vault (name or account value missing)");
  const stock = stockRaw ? parsePerpStock(stockRaw) : null;
  if (hype && stockRaw && !stock) errors.push("Perp universe (open interest missing)");
  const lightning = lightningRaw ? newestLightning(lightningRaw) : null;
  if (chainId === "btc" && lightningRaw && !lightning) {
    errors.push("Lightning graph (capacity missing)");
  }

  const llamaChain = LLAMA_CHAIN[chainId];
  const report = assembleLiquidity({
    chain: chainId,
    asOf: Date.now(),
    perp,
    spot,
    vaultUsd: vault?.usd ?? null,
    perpStock: stock,
    lightning,
    chainTvlUsd: llama?.chainTvl.get(llamaChain) ?? null,
    protocols: llama?.protocols ?? [],
  });
  report.errors = errors;
  return report;
}
