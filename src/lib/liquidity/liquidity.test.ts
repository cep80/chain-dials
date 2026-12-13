import { describe, expect, it } from "vitest";
import { assembleLiquidity } from "@/lib/liquidity/assemble";
import { parseL2Book, topOfBook } from "@/lib/liquidity/book";
import {
  hypeUsdcCoin,
  parseChainTvl,
  parseHlpEquity,
  newestLightning,
  parsePerpStock,
} from "@/lib/liquidity/parse";
import { venueRows } from "@/lib/liquidity/venues";

describe("top of book", () => {
  it("measures spread, notional, and how far the snapshot reaches", () => {
    const book = topOfBook(
      [
        { px: 100, sz: 2 },
        { px: 99, sz: 1 },
      ],
      [
        { px: 101, sz: 1 },
        { px: 102, sz: 4 },
      ],
    );
    expect(book).not.toBeNull();
    expect(book!.mid).toBeCloseTo(100.5);
    expect(book!.spreadBps).toBeCloseTo((1 / 100.5) * 10_000);
    expect(book!.book.bidUsd).toBeCloseTo(100 * 2 + 99);
    expect(book!.book.askUsd).toBeCloseTo(101 + 102 * 4);
    expect(book!.book.bidLevels).toBe(2);
    expect(book!.book.reachBps).toBeCloseTo((1.5 / 100.5) * 10_000);
  });

  it("sorts an unsorted book and rejects a crossed one", () => {
    const sorted = topOfBook(
      [
        { px: 99, sz: 1 },
        { px: 100, sz: 1 },
      ],
      [
        { px: 102, sz: 1 },
        { px: 101, sz: 1 },
      ],
    );
    expect(sorted!.spreadBps).toBeCloseTo((1 / 100.5) * 10_000);
    expect(topOfBook([{ px: 105, sz: 1 }], [{ px: 100, sz: 1 }])).toBeNull();
    expect(topOfBook([], [{ px: 100, sz: 1 }])).toBeNull();
  });

  it("reads a Hyperliquid l2Book body", () => {
    const book = parseL2Book({
      levels: [
        [{ px: "61.103", sz: "2", n: 1 }],
        [{ px: "61.104", sz: "3", n: 1 }],
      ],
    });
    expect(book!.spreadBps).toBeGreaterThan(0);
    expect(book!.spreadBps).toBeLessThan(1);
    expect(book!.book.bidUsd).toBeCloseTo(61.103 * 2);
  });
});

describe("upstream parsers", () => {
  it("finds the HYPE/USDC spot coin", () => {
    expect(
      hypeUsdcCoin({
        tokens: [
          { index: 0, name: "USDC" },
          { index: 1, name: "HYPE" },
        ],
        universe: [{ name: "@107", tokens: [1, 0] }],
      }),
    ).toBe("@107");
    expect(hypeUsdcCoin({ tokens: [], universe: [] })).toBeNull();
  });

  it("keeps the newest lightning snapshot when an older day is larger", () => {
    const row = newestLightning([
      { added: 1781568000, total_capacity: 479_800_025_790, channel_count: 40_000 },
      { added: 1792540800, total_capacity: 253_094_023_783, channel_count: 25_211 },
    ]);
    expect(row?.capacitySats).toBe(253_094_023_783);
    expect(row?.channels).toBe(25_211);
    expect(row?.nodes).toBeNull();
    const withNodes = newestLightning([
      {
        added: 1792540800,
        total_capacity: 100,
        channel_count: 10,
        clearnet_nodes: 1,
        tor_nodes: 2,
        clearnet_tor_nodes: 3,
        unannounced_nodes: 4,
      },
    ]);
    expect(withNodes?.nodes).toBe(10);
    expect(row?.added).toBe("2026-10-21T00:00:00.000Z");
  });

  it("sums perp open interest in dollars and day notional", () => {
    expect(
      parsePerpStock([
        { universe: [{ name: "HYPE" }] },
        [
          { markPx: "10", openInterest: "2", dayNtlVlm: "100" },
          { markPx: "5", openInterest: "4", dayNtlVlm: "50" },
        ],
      ]),
    ).toEqual({ oiUsd: 40, dayNtlUsd: 150 });
  });

  it("takes HLP day-window account value and rejects another vault", () => {
    const body = {
      name: "Hyperliquidity Provider (HLP)",
      portfolio: [
        ["day", { accountValueHistory: [[1, "10"], [2, "12"]] }],
        ["allTime", { accountValueHistory: [[3, "99"]] }],
      ],
    };
    expect(parseHlpEquity(body)).toEqual({ usd: 12, at: 2 });
    expect(parseHlpEquity({ ...body, name: "Other" })).toBeNull();
  });

  it("picks one chain's DefiLlama total", () => {
    expect(
      parseChainTvl(
        [
          { name: "Ethereum", tvl: 32 },
          { name: "Solana", tvl: 4 },
        ],
        "Solana",
      ),
    ).toBe(4);
  });
});

describe("venue lineup", () => {
  it("keeps allowlisted Ethereum venues and skips everything else", () => {
    const rows = venueRows("eth", [
      { name: "Uniswap V4", chainTvls: { Ethereum: 633 } },
      { name: "Aave V3", chainTvls: { Ethereum: 10, "Ethereum-borrowed": 7 } },
      { name: "Some Farm", chainTvls: { Ethereum: 999 } },
      { name: "Lido Liquid Staking", chainTvls: { Solana: 3 } },
    ]);
    expect(rows.map((row) => row.label)).toEqual(["Uniswap V4", "Aave V3"]);
    expect(rows[1]!.value).toBe(10);
    expect(rows.every((row) => row.source === "DefiLlama")).toBe(true);
  });
});

describe("assemble", () => {
  it("lines the forms up without folding them into one number", () => {
    const report = assembleLiquidity({
      chain: "hype",
      asOf: 1,
      perp: {
        mid: 61,
        spreadBps: 0.16,
        book: { bidUsd: 80_000, askUsd: 100_000, bidLevels: 20, askLevels: 20, reachBps: 4.2 },
      },
      spot: null,
      vaultUsd: 138_000_000,
      perpStock: { oiUsd: 1_000_000_000, dayNtlUsd: 2_000_000_000 },
      lightning: null,
      chainTvlUsd: 2_170_000_000,
      protocols: [{ name: "Hyperliquid Earn", chainTvls: { "Hyperliquid L1": 1_400_000_000 } }],
    });
    expect(report.rows.map((row) => row.form)).toEqual([
      "book",
      "open-interest",
      "turnover",
      "vault",
      "lending",
      "chain-tvl",
    ]);
    expect(report.rows[0]!.value).toBeCloseTo(0.16);
    expect(report.rows[0]!.unit).toBe("bps");
    const dated = assembleLiquidity({
      chain: "btc",
      asOf: 1,
      perp: null,
      spot: null,
      vaultUsd: null,
      perpStock: null,
      lightning: {
        capacitySats: 257_050_364_760,
        nodes: 15255,
        channels: 25211,
        added: "2026-10-21T00:00:00.000Z",
      },
      chainTvlUsd: null,
      protocols: [],
    });
    expect(dated.rows[0]!.note).toContain("Oct 20, 2026, 7:00 PM CDT");
    const total = report.rows.find((row) => row.id === "chain-tvl")!;
    expect(total.value).toBe(2_170_000_000);
    expect(total.value).not.toBe(
      report.rows.filter((row) => row.unit === "usd").reduce((sum, row) => sum + row.value, 0),
    );
  });
});
