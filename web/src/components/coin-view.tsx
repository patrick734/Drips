"use client";

import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { drip, useCoin, useNames } from "@/lib/coins";
import { explorerAddress } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { STATE, usePlans } from "@/lib/plans";
import { ClaimBox } from "./claim-box";
import { CoinArt } from "./coin-art";
import { PlanList } from "./plan-list";
import { StartPlan } from "./start-plan";
import { Stat } from "./ui";

/** A coin's page: start a recurring buy of it, and see the plans buying it. */
export function CoinView({ coin }: { coin: Address }) {
  const { address } = useAccount();
  const c = useCoin(coin);
  const ids = useReadContract({
    ...drip,
    functionName: "plansForCoin",
    args: [coin],
    query: { enabled: IS_LIVE, refetchInterval: 12_000 },
  }).data as readonly bigint[] | undefined;
  const { plans, refetch } = usePlans([...(ids ?? [])].reverse().slice(0, SITE.boardSize));
  const active = plans.filter((p) => p.state === STATE.Active);
  const stopped = plans.filter((p) => p.state !== STATE.Active);
  const spent = plans.reduce((a, p) => a + p.spent, 0n);
  const creatorName = useNames(c.creator ? [c.creator] : [])(c.creator ?? "");
  const mine = !!address && !!c.creator && address.toLowerCase() === c.creator.toLowerCase();
  const sym = c.symbol ? `$${c.symbol}` : "this coin";
  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CoinArt src={c.image} symbol={c.symbol} size={72} />
          <div className="min-w-0 flex-1">
            <span className="label">Recurring buys</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">
              {c.name ?? "…"} <span className="text-gold">{c.symbol ? `$${c.symbol}` : ""}</span>
            </h1>
            {c.description && <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-soft">{c.description}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Running plans" accent="gold" value={String(active.length)} sub={`${ids?.length ?? 0} started in all`} />
          <Stat label="Bought through Drip" value={fmt(spent)} sub="HYPE" />
          <Stat
            label="Creator"
            value={c.creator ? (creatorName ?? short(c.creator)) : c.loading ? "…" : "none"}
            sub={c.creator ? "earns a share of the fee on buys" : "this coin names no creator"}
          />
          <Stat
            label="Coin"
            accent="sea"
            value={short(coin)}
            sub={
              <a href={explorerAddress(coin)} target="_blank" rel="noreferrer" className="hover:text-sea">
                explorer ↗
              </a>
            }
          />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <span className="label">Plans buying {sym}</span>
            <div className="mt-3">
              <PlanList plans={active} symbol={c.symbol} decimals={c.decimals ?? 18} empty="No plans are buying this coin yet. Start the first one." />
            </div>
          </div>
          {stopped.length > 0 && (
            <div className="panel p-4 sm:p-5">
              <span className="label">Stopped</span>
              <div className="mt-3">
                <PlanList plans={stopped} symbol={c.symbol} decimals={c.decimals ?? 18} empty="" />
              </div>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <StartPlan coin={coin} symbol={c.symbol} decimals={c.decimals ?? 18} onDone={refetch} />
          </div>
          {c.creator && (
            <div className="panel p-4 sm:p-5">
              <span className="label">{mine ? "Your earnings from this coin's buys" : "The creator's earnings"}</span>
              <div className="mt-3">
                <ClaimBox creator={c.creator} mine={mine} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
