"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BaseError, ContractFunctionRevertedError, type Address, type PublicClient } from "viem";
import { usePublicClient, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE } from "@/config/site";
import { drip } from "./coins";

/** Matches the contract's State enum. */
export const STATE = { None: 0, Active: 1, Stopped: 2 } as const;

export type Plan = {
  id: bigint;
  owner: Address;
  state: number;
  createdAt: number;
  interval: number;
  nextAt: number;
  buys: number;
  coin: Address;
  perBuy: bigint;
  bounty: bigint;
  minRate: bigint;
  balance: bigint;
  spent: bigint;
  bought: bigint;
};

/** Reads plans by id. */
export function usePlans(ids: readonly bigint[]) {
  const q = useReadContract({
    ...drip,
    functionName: "getPlans",
    args: [ids as bigint[]],
    query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 12_000 },
  });
  const plans: Plan[] = ((q.data as unknown[] | undefined) ?? []).map((x, i) => {
    const p = x as Record<string, unknown>;
    return {
      ...(p as unknown as Plan),
      id: ids[i],
      state: Number(p.state),
      createdAt: Number(p.createdAt),
      interval: Number(p.interval),
      nextAt: Number(p.nextAt),
      buys: Number(p.buys),
    };
  });
  return {
    plans,
    refetch: q.refetch,
    isLoading: q.isLoading && ids.length > 0,
  };
}

/** Reads a revert that carries CheckResult(ready, out). */
function readCheck(e: unknown): { ready: boolean; out: bigint } {
  const r = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
  if (r?.data?.errorName === "CheckResult")
    return {
      ready: r.data.args?.[0] as boolean,
      out: r.data.args?.[1] as bigint,
    };
  throw e;
}

/** Whether a plan could run a buy right now, and how many tokens it would get. */
export async function checkPlan(pc: PublicClient, id: bigint) {
  try {
    await pc.simulateContract({ ...drip, functionName: "check", args: [id] });
  } catch (e) {
    return readCheck(e);
  }
  throw new Error("No check result");
}

/** Tokens the pool gives right now for `amountIn` HYPE. */
export async function poolQuote(pc: PublicClient, coin: Address, amountIn: bigint) {
  try {
    await pc.simulateContract({
      ...drip,
      functionName: "quoteFor",
      args: [coin, amountIn],
    });
  } catch (e) {
    return readCheck(e).out;
  }
  throw new Error("No quote");
}

/** Check results for the active plans among `plans`, refreshed every 10 seconds. */
export function useChecks(plans: readonly Plan[]) {
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const active = plans.filter((p) => p.state === STATE.Active);
  return useQuery({
    queryKey: ["checks", active.map((p) => `${p.id}:${p.nextAt}:${p.balance}`).join(",")],
    enabled: IS_LIVE && !!pc && active.length > 0,
    refetchInterval: 10_000,
    queryFn: async () => {
      const out: Record<string, { ready: boolean; out: bigint }> = {};
      await Promise.all(
        active.map(async (p) => {
          try {
            out[String(p.id)] = await checkPlan(pc!, p.id);
          } catch {
            out[String(p.id)] = { ready: false, out: 0n };
          }
        }),
      );
      return out;
    },
  });
}

/** Waits until `value` has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** "hourly", "every 4h", "daily", "every 3d", "weekly"… */
export function every(seconds: number) {
  if (seconds === 3600) return "hourly";
  if (seconds === 86_400) return "daily";
  if (seconds === 604_800) return "weekly";
  if (seconds % 86_400 === 0) return `every ${seconds / 86_400}d`;
  if (seconds % 3600 === 0) return `every ${seconds / 3600}h`;
  return `every ${Math.round(seconds / 60)}m`;
}

/** "in 3h 20m", "in 2d 4h", "now". */
export function until(t: number, now: number) {
  const s = t - now;
  if (s <= 0) return "now";
  if (s < 3600) return `in ${Math.ceil(s / 60)}m`;
  if (s < 86_400) return `in ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `in ${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
}

/** Buys a plan's balance still covers. */
export const buysLeft = (p: Plan) => (p.perBuy + p.bounty === 0n ? 0n : p.balance / (p.perBuy + p.bounty));
