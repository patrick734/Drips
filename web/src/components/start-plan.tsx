"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { parseEther, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { drip } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt } from "@/lib/format";
import { confirmed, explain, useReadyWallet } from "@/lib/hooks";
import { every, poolQuote, useDebounced } from "@/lib/plans";

const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;
const parse = (v: string) => {
  try {
    return v ? parseEther(v) : 0n;
  } catch {
    return 0n;
  }
};

/** Start a recurring buy of a coin: amount per buy, how often, how many buys to fund, a price cap and a bounty. */
export function StartPlan({ coin, symbol, decimals = 18, onDone }: { coin: Address; symbol?: string; decimals?: number; onDone?: () => unknown }) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [per, setPer] = useState<string>(SITE.perBuys[1]);
  const [interval, setInterval_] = useState<number>(SITE.intervals[2][1]);
  const [count, setCount] = useState<number>(SITE.buyCounts[1]);
  const [cap, setCap] = useState<number>(SITE.priceCaps[2]);
  const [bounty, setBounty] = useState<string>(SITE.bounties[1]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);
  const sym = symbol ? `$${symbol}` : "tokens";
  const feeBps =
    (useReadContract({
      ...drip,
      functionName: "feeBps",
      query: { enabled: IS_LIVE },
    }).data as number | undefined) ?? 0;
  const hype = useBalance({
    address,
    chainId: ELYSIUM.id,
    query: { enabled: !!address, refetchInterval: 10_000 },
  }).data?.value;

  const perBuy = parse(per);
  const bountyWei = parse(bounty);
  const deposit = (perBuy + bountyWei) * BigInt(count);
  const amountIn = perBuy - (perBuy * BigInt(feeBps)) / 10_000n;
  const debounced = useDebounced(amountIn);
  const now = useQuery({
    queryKey: ["quote", coin, String(debounced)],
    enabled: IS_LIVE && !!pc && debounced > 0n,
    refetchInterval: 10_000,
    retry: false,
    queryFn: () => poolQuote(pc!, coin, debounced),
  });
  const out = now.data;
  // Tokens per 1 HYPE swapped right now; the cap allows the price to rise by `cap`% before buys wait.
  const rate = out != null && debounced > 0n ? (out * 10n ** 18n) / debounced : undefined;
  const minRate = cap === 0 || rate == null ? 0n : (rate * 100n) / BigInt(100 + cap);
  const tooMuch = hype != null && deposit > hype;

  const start = async () => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Start the plan: confirm in wallet…");
      const hash = await writeContractAsync({
        ...drip,
        functionName: "start",
        args: [coin, perBuy, interval, bountyWei, minRate],
        value: deposit,
      });
      setBusy("Starting…");
      await confirmed(pc!, hash);
      setMsg({
        text: "Plan started. The first buy is due now; anyone can run it for the bounty.",
        tx: hash,
      });
      await Promise.all([qc.invalidateQueries(), onDone?.()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <span className="label">Start a recurring buy</span>
      <div>
        <div className="flex items-center justify-between">
          <span className="label">HYPE per buy</span>
          <span className="num text-[11px] text-muted">{hype != null ? `you hold ${fmt(hype)}` : ""}</span>
        </div>
        <input
          value={per}
          onChange={(e) => (setPer(e.target.value.replace(/[^0-9.]/g, "")), setMsg(null))}
          inputMode="decimal"
          aria-label="per buy"
          className="num mt-2 h-11 w-full border border-line bg-panel-2 px-3 text-[15px] outline-none focus:border-gold/60"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SITE.perBuys.map((a) => (
            <button key={a} onClick={() => setPer(a)} className={chip(per === a)}>
              {a}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-16">How often</span>
        {SITE.intervals.map(([label, s]) => (
          <button key={s} onClick={() => setInterval_(s)} className={chip(interval === s)}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-16">Buys</span>
        {SITE.buyCounts.map((n) => (
          <button key={n} onClick={() => setCount(n)} className={chip(count === n)}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-16">Price cap</span>
        {SITE.priceCaps.map((c) => (
          <button key={c} onClick={() => setCap(c)} className={chip(cap === c)}>
            {c ? `+${c}%` : "none"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label w-16">Bounty</span>
        {SITE.bounties.map((b) => (
          <button key={b} onClick={() => setBounty(b)} className={chip(bounty === b)}>
            {b}
          </button>
        ))}
      </div>
      <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12.5px] leading-relaxed">
        <div className="flex justify-between">
          <span className="text-muted">Each buy right now</span>
          <span className="text-soft">{now.isError ? "no Montra pool" : out != null ? `${fmt(out, decimals)} ${sym}` : perBuy > 0n ? "…" : "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Schedule</span>
          <span className="text-soft">
            {per || "0"} HYPE {every(interval)} × {count}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Price cap</span>
          <span className="text-soft">{cap ? `pauses above +${cap}%` : "none"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Deposit now</span>
          <b className="text-gold">{fmt(deposit)} HYPE</b>
        </div>
        <div className="mt-1 text-[11px] text-dim">
          Includes the bounties ({bounty} HYPE per buy). Drip&apos;s {feeBps / 100}% and the pool&apos;s fee come out of each buy.
        </div>
      </div>
      {tooMuch && <p className="num text-[11.5px] text-amber">More than you hold. Pick fewer buys or a smaller amount.</p>}
      <button onClick={() => void start()} disabled={!IS_LIVE || !!busy || perBuy === 0n || out == null || tooMuch} className="btn btn-gold h-12 w-full">
        {busy ?? (!IS_LIVE ? "Opens at launch" : "Start plan")}
      </button>
      {msg && (
        <p className="num text-[12.5px] text-soft">
          {msg.text}{" "}
          {msg.tx && (
            <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
              tx ↗
            </a>
          )}
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-dim">
        Tokens go straight to your wallet on each buy. What&apos;s left stays in the contract: top up or stop the plan for a refund any time.
      </p>
    </div>
  );
}
