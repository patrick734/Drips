"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { parseEther } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { ELYSIUM } from "@/config/site";
import { drip, useNames, useTickers } from "@/lib/coins";
import { explorerAddress, explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { confirmed, explain, useNow, useReadyWallet } from "@/lib/hooks";
import { STATE, buysLeft, every, until, useChecks, type Plan } from "@/lib/plans";

/** A list of plans: schedule, progress and status, with Run (anyone, when due) and Top up / Stop (owner). */
export function PlanList({
  plans,
  symbol,
  decimals = 18,
  showCoin = false,
  empty,
}: {
  plans: readonly Plan[];
  symbol?: string;
  decimals?: number;
  showCoin?: boolean;
  empty: string;
}) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const now = useNow();
  const checks = useChecks(plans).data ?? {};
  const tickers = useTickers(showCoin ? plans.map((p) => p.coin) : []);
  const names = useNames(plans.map((p) => p.owner));
  const [busy, setBusy] = useState<string | null>(null);
  const [topUp, setTopUp] = useState<{ id: string; v: string } | null>(null);
  const [msg, setMsg] = useState<{
    id: string;
    text: string;
    tx?: string;
  } | null>(null);

  const act = async (p: Plan, fn: "run" | "stop" | "topUp", value?: bigint) => {
    const id = String(p.id);
    setMsg(null);
    try {
      setBusy(id);
      await ensure();
      const hash =
        fn === "topUp"
          ? await writeContractAsync({
              ...drip,
              functionName: "topUp",
              args: [p.id],
              value,
            })
          : await writeContractAsync({
              ...drip,
              functionName: fn,
              args: [p.id],
            });
      await confirmed(pc!, hash);
      setMsg({
        id,
        text:
          fn === "run"
            ? `Bought for its owner. The ${fmt(p.bounty)} HYPE bounty is in your wallet.`
            : fn === "stop"
              ? `Stopped. ${fmt(p.balance)} HYPE was sent back.`
              : `Topped up with ${fmt(value ?? 0n)} HYPE.`,
        tx: hash,
      });
      setTopUp(null);
      await qc.invalidateQueries();
    } catch (e) {
      setMsg({ id, text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  // Shown below the list, not in the row: a plan can leave a filtered list as soon as its action confirms.
  const note = msg && (
    <p className="num mt-2 text-[12px] text-soft">
      Plan #{msg.id}: {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
  if (plans.length === 0)
    return (
      <div>
        {empty && <p className="text-[13px] text-muted">{empty}</p>}
        {note}
      </div>
    );
  return (
    <div>
      <div className="divide-y divide-line border-y border-line">
        {plans.map((p) => {
          const id = String(p.id);
          const c = checks[id];
          const active = p.state === STATE.Active;
          const mine = !!address && address.toLowerCase() === p.owner.toLowerCase();
          const left = buysLeft(p);
          const tick = (showCoin ? tickers(p.coin) : symbol ? `$${symbol}` : undefined) ?? "tokens";
          const ready = active && !!c?.ready;
          const status = !active
            ? "Stopped"
            : ready
              ? "Due now"
              : left === 0n
                ? "Out of HYPE"
                : p.nextAt > now
                  ? `Next buy ${until(p.nextAt, now)}`
                  : c
                    ? c.out === 0n
                      ? "Waiting: the pool can't fill it"
                      : "Waiting: price above its cap"
                    : "Checking…";
          return (
            <div key={id} data-plan={id} className="num grid gap-2 py-3 text-[12.5px] sm:grid-cols-[1.1fr_1.6fr_1.1fr_auto] sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-gold">
                    {fmt(p.perBuy)} HYPE {every(p.interval)}
                  </span>
                  <span className="text-dim">#{id}</span>
                </div>
                <div className="text-[11.5px] text-muted">
                  {showCoin && (
                    <>
                      <Link href={`/coin/${p.coin}`} className="text-soft hover:text-sea">
                        {tickers(p.coin) ?? short(p.coin)}
                      </Link>
                      {" · "}
                    </>
                  )}
                  by{" "}
                  <a href={explorerAddress(p.owner)} target="_blank" rel="noreferrer" className="hover:text-sea">
                    {mine ? "you" : (names(p.owner) ?? short(p.owner))}
                  </a>
                </div>
              </div>
              <div className="text-soft">
                {p.buys} buy{p.buys === 1 ? "" : "s"} · {fmt(p.bought, decimals)} {tick} for {fmt(p.spent)} HYPE
                <div className="text-[11.5px] text-muted">
                  {active ? `${fmt(p.balance)} HYPE left (${left} more buy${left === 1n ? "" : "s"})` : "refunded"}
                  {active && ready && c ? ` · next gets ${fmt(c.out, decimals)} ${tick}` : ""}
                </div>
              </div>
              <div className="text-[11.5px] text-muted">
                <div className={ready ? "text-gold" : status.startsWith("Waiting") || status === "Out of HYPE" ? "text-amber" : ""}>{status}</div>
                <div>{fmt(p.bounty)} HYPE bounty per buy</div>
              </div>
              <div className="flex flex-wrap gap-1.5 sm:justify-end">
                {ready && (
                  <button onClick={() => void act(p, "run")} disabled={!!busy} className="btn btn-gold h-9 px-3 text-[11px]">
                    {busy === id ? "Buying…" : `Run · earn ${fmt(p.bounty)}`}
                  </button>
                )}
                {active && mine && (
                  <>
                    <button onClick={() => setTopUp(topUp?.id === id ? null : { id, v: fmt(p.perBuy + p.bounty) })} disabled={!!busy} className="btn h-9 px-3 text-[11px]">
                      Top up
                    </button>
                    <button onClick={() => void act(p, "stop")} disabled={!!busy} className="btn h-9 px-3 text-[11px]">
                      {busy === id ? "…" : "Stop"}
                    </button>
                  </>
                )}
              </div>
              {topUp?.id === id && (
                <div className="flex gap-2 sm:col-span-4">
                  <input
                    value={topUp.v}
                    onChange={(e) =>
                      setTopUp({
                        id,
                        v: e.target.value.replace(/[^0-9.]/g, ""),
                      })
                    }
                    inputMode="decimal"
                    aria-label="top up"
                    className="num h-9 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
                  />
                  <button
                    onClick={() => {
                      let v = 0n;
                      try {
                        v = parseEther(topUp.v);
                      } catch {}
                      if (v > 0n) void act(p, "topUp", v);
                    }}
                    disabled={!!busy}
                    className="btn btn-gold h-9 px-3 text-[11px]"
                  >
                    {busy === id ? "…" : "Add HYPE"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {note}
    </div>
  );
}
