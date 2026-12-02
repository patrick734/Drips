"use client";

import { useQuery } from "@tanstack/react-query";
import { isAddress, type Address } from "viem";
import { useReadContracts } from "wagmi";
import { ELYSIUM, SITE } from "@/config/site";
import { elyReverseAbi, erc20Abi, montraCoinAbi, dripAbi } from "./abis";

export const ZERO = "0x0000000000000000000000000000000000000000" as Address;
export const drip = {
  address: SITE.addresses.drip as Address,
  abi: dripAbi,
  chainId: ELYSIUM.id,
} as const;

export const lastIds = (count: bigint | undefined, n: number) => {
  const c = Number(count ?? 0n);
  return Array.from({ length: Math.min(c, n) }, (_, i) => BigInt(c - 1 - i));
};
export const newest = (ids: readonly bigint[] | undefined, n: number) => [...(ids ?? [])].slice(-n).reverse();

export const ipfsUrl = (u: string) => (u.startsWith("ipfs://") ? SITE.ipfsGateway + u.slice(7).replace(/^ipfs\//, "") : /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null);

export type CoinInfo = {
  name?: string;
  symbol?: string;
  decimals?: number;
  creator?: Address;
  image?: string | null;
  description?: string;
  isCoin: boolean;
  loading: boolean;
};

/** A coin's name, ticker and creator from the chain, and its image and description from its Montra metadata. */
export function useCoin(coin?: Address): CoinInfo {
  const on = !!coin && isAddress(coin);
  const reads = useReadContracts({
    allowFailure: true,
    contracts: [
      {
        address: coin as Address,
        abi: erc20Abi,
        functionName: "name",
        chainId: ELYSIUM.id,
      },
      {
        address: coin as Address,
        abi: erc20Abi,
        functionName: "symbol",
        chainId: ELYSIUM.id,
      },
      {
        address: coin as Address,
        abi: montraCoinAbi,
        functionName: "creator",
        chainId: ELYSIUM.id,
      },
      {
        address: coin as Address,
        abi: montraCoinAbi,
        functionName: "tokenURI",
        chainId: ELYSIUM.id,
      },
      {
        address: coin as Address,
        abi: erc20Abi,
        functionName: "decimals",
        chainId: ELYSIUM.id,
      },
    ],
    query: { enabled: on, staleTime: 300_000 },
  });
  const r = reads.data;
  const uri = r?.[3]?.result as string | undefined;
  const meta = useQuery({
    queryKey: ["coin-meta", uri],
    enabled: !!uri && !!ipfsUrl(uri),
    staleTime: 3_600_000,
    retry: 1,
    queryFn: async () => {
      const res = await fetch(ipfsUrl(uri!)!, {
        referrerPolicy: "no-referrer",
      });
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { image?: string; description?: string };
      return {
        image: typeof j.image === "string" ? ipfsUrl(j.image) : null,
        description: typeof j.description === "string" ? j.description.slice(0, 600) : undefined,
      };
    },
  });
  const creator = r?.[2]?.result as Address | undefined;
  return {
    name: r?.[0]?.result as string | undefined,
    symbol: r?.[1]?.result as string | undefined,
    decimals: r?.[4]?.result as number | undefined,
    creator,
    image: meta.data?.image,
    description: meta.data?.description,
    isCoin: !!creator && creator !== ZERO,
    loading: on && reads.isLoading,
  };
}

/** Coin tickers for a set of coins. */
export function useTickers(coins: readonly Address[]) {
  const list = [...new Set(coins.map((c) => c.toLowerCase()))] as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.map((address) => ({
      address,
      abi: erc20Abi,
      functionName: "symbol" as const,
      chainId: ELYSIUM.id,
    })),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (c: Address) => {
    const s = q.data?.[list.indexOf(c.toLowerCase() as Address)]?.result as string | undefined;
    return s ? `$${s}` : undefined;
  };
}

/** Primary .ely names for a set of wallets (missing = none). */
export function useNames(wallets: readonly Address[]) {
  const list = [...new Set(wallets.map((w) => w.toLowerCase()))] as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.map((a) => ({
      address: SITE.elyNames.reverse,
      abi: elyReverseAbi,
      functionName: "nameOf" as const,
      args: [a] as const,
      chainId: ELYSIUM.id,
    })),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  const names: Record<string, string> = {};
  list.forEach((a, i) => {
    const n = q.data?.[i]?.result as string | undefined;
    if (n) names[a] = `${n}.ely`;
  });
  return (a: string) => names[a.toLowerCase()];
}

export function ago(t: number, now: number): string {
  const s = Math.max(0, now - t);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
