"use client";

import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { drip, lastIds } from "@/lib/coins";
import { STATE, useChecks, usePlans } from "@/lib/plans";
import { ClaimBox } from "./claim-box";
import { PlanList } from "./plan-list";
import { Section } from "./ui";

/** Active plans with a buy due right now (out of the latest `boardSize`), then the rest still running. */
export function DueBoard({ index }: { index: string }) {
  const count = useReadContract({
    ...drip,
    functionName: "planCount",
    query: { enabled: IS_LIVE, refetchInterval: 12_000 },
  }).data as bigint | undefined;
  const { plans, isLoading } = usePlans(lastIds(count, SITE.boardSize));
  const active = plans.filter((p) => p.state === STATE.Active);
  const checks = useChecks(active);
  const due = active.filter((p) => checks.data?.[String(p.id)]?.ready);
  const rest = active.filter((p) => !checks.data?.[String(p.id)]?.ready);
  return (
    <>
      <Section id="due" index={index} title="Due now" right={<span className="num text-[11.5px] text-muted">{due.length} due · anyone can run them for the bounty</span>}>
        <PlanList
          plans={due}
          showCoin
          empty={
            !IS_LIVE
              ? "Plans appear here once Drip is live."
              : isLoading || checks.isLoading
                ? "Checking plans…"
                : "No buys are due right now. Plans move here the moment their next buy is due."
          }
        />
      </Section>
      <Section
        id="running"
        index={String(Number(index) + 1).padStart(2, "0")}
        title="Running plans"
        right={<span className="num text-[11.5px] text-muted">{rest.length} waiting</span>}
      >
        <PlanList plans={rest} showCoin empty={IS_LIVE ? "No other running plans." : "Plans appear here once Drip is live."} />
      </Section>
    </>
  );
}

/** The connected wallet's plans, newest first, plus its creator earnings. */
export function MyPlans({ index }: { index: string }) {
  const { address } = useAccount();
  const ids = useReadContract({
    ...drip,
    functionName: "plansOf",
    args: [address!],
    query: { enabled: IS_LIVE && !!address, refetchInterval: 12_000 },
  }).data as readonly bigint[] | undefined;
  const { plans } = usePlans([...(ids ?? [])].reverse().slice(0, SITE.boardSize));
  return (
    <Section id="mine" index={index} title="My plans">
      {!address ? (
        <p className="text-[13px] text-muted">Connect your wallet to see your plans.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <PlanList plans={plans} showCoin empty="You haven't started a plan yet. Open a coin to start one." />
          <div>
            <span className="label">If you launched a coin: your share of Drip&apos;s fee on its buys</span>
            <div className="mt-3">
              <ClaimBox creator={address} mine />
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
