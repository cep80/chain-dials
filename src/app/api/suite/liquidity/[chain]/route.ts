import { NextResponse } from "next/server";
import { isChainId } from "@/lib/chains/registry";
import { loadLiquidity } from "@/lib/liquidity/load";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ chain: string }> },
) {
  const { chain } = await ctx.params;
  if (!isChainId(chain)) {
    return NextResponse.json({ error: "unknown chain" }, { status: 404 });
  }
  try {
    const report = await loadLiquidity(chain);
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "liquidity fetch failed" },
      { status: 502 },
    );
  }
}
