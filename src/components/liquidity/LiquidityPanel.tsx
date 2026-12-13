"use client";

import { ReadingStatus } from "@/components/status/ReadingStatus";
import { useJsonResource } from "@/hooks/useJsonResource";
import { useChain } from "@/lib/chains/context";
import { formatBtc, formatCompactUsd, formatInteger } from "@/lib/format";
import {
  FORM_LABEL,
  type LiquidityReport,
  type LiquidityRow,
  type LiquidityUnit,
} from "@/lib/liquidity/types";

function formatValue(value: number, unit: LiquidityUnit): string {
  if (unit === "usd") return formatCompactUsd(value);
  if (unit === "btc") return formatBtc(value, 2);
  if (unit === "count") return formatInteger(value);
  const digits = value < 10 ? 2 : 1;
  return `${value.toFixed(digits)} bps`;
}

function bookDetail(row: LiquidityRow): string | null {
  if (!row.book) return null;
  const reach = row.book.reachBps < 10 ? row.book.reachBps.toFixed(1) : row.book.reachBps.toFixed(0);
  return `Bid ${formatCompactUsd(row.book.bidUsd)}, ask ${formatCompactUsd(row.book.askUsd)}. ${row.book.bidLevels} bid levels and ${row.book.askLevels} ask levels, out to ${reach} bps from the mid.`;
}

export function LiquidityPanel() {
  const chain = useChain();
  const { data, loading, error, updatedAt } = useJsonResource<LiquidityReport>(
    `/api/suite/liquidity/${chain.id}`,
    { staleMs: 45_000, pollMs: 20_000 },
  );
  const rows = data?.rows ?? [];
  const groups: { form: LiquidityRow["form"]; rows: LiquidityRow[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.form === row.form) last.rows.push(row);
    else groups.push({ form: row.form, rows: [row] });
  }

  return (
    <section className="mt-10" aria-labelledby="liquidity-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="liquidity-heading" className="text-2xl font-bold text-paper">
            Liquidity
          </h2>
          <p className="mt-1 max-w-xl text-sm text-paper-muted">
            Each row is one form, with its source named on the row.
          </p>
        </div>
        <ReadingStatus
          updatedAt={updatedAt}
          loading={loading}
          error={error}
          staleMs={45_000}
        />
      </div>

      <div className="rounded-[14px] border border-line bg-ink-elevated/70">
        {rows.length === 0 ? (
          <p className="px-4 py-5 text-sm text-paper-muted">
            {error
              ? "The sources did not answer."
              : "Reading public books and reported balances."}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.form} className="border-b border-line/80 last:border-b-0">
              <p className="px-4 pt-3 text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                {FORM_LABEL[group.form]}
              </p>
              <ul>
                {group.rows.map((row) => {
                  const detail = bookDetail(row);
                  return (
                    <li
                      key={row.id}
                      className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-paper">{row.label}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-paper-muted">
                          {detail ? `${detail} ` : null}
                          {row.note}{" "}
                          <span className="text-paper-muted/80">{row.source}</span>
                        </p>
                      </div>
                      <p className="mono shrink-0 text-sm text-accent">
                        {formatValue(row.value, row.unit)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
        {data && data.errors.length > 0 ? (
          <p className="border-t border-line/80 px-4 py-3 text-xs text-warn">
            Some sources missed this pass: {data.errors.join("; ")}
          </p>
        ) : null}
      </div>
    </section>
  );
}
