"use client";

import { isAddress, type Address } from "viem";
import { useAccount, useBalance, useReadContracts } from "wagmi";
import { ELYSIUM } from "@/config/site";
import { erc20Abi } from "./abis";

export const HYPE = "0x0000000000000000000000000000000000000000" as Address;

export type Asset = {
  /** address(0) for HYPE. */
  token: Address;
  isHype: boolean;
  symbol: string;
  decimals: number;
  /** The connected wallet's balance (undefined when not connected or still loading). */
  balance?: bigint;
  /** Ready to use: HYPE, or a token whose decimals were read. */
  ready: boolean;
  /** The typed text isn't a token on Elysium. */
  invalid: boolean;
};

/** Resolves "HYPE" or a token address into symbol, decimals and the wallet's balance. */
export function useAsset(input: string): Asset {
  const { address } = useAccount();
  const raw = input.trim();
  const isHype = raw === "" || raw.toUpperCase() === "HYPE";
  const token = (isHype ? HYPE : raw) as Address;
  const valid = isHype || isAddress(raw);
  const native = useBalance({
    address,
    chainId: ELYSIUM.id,
    query: { enabled: isHype && !!address, refetchInterval: 15_000 },
  });
  const t = { address: token, abi: erc20Abi, chainId: ELYSIUM.id } as const;
  const reads = useReadContracts({
    allowFailure: true,
    contracts: [
      { ...t, functionName: "symbol" },
      { ...t, functionName: "decimals" },
      { ...t, functionName: "balanceOf", args: [address ?? HYPE] },
    ],
    query: { enabled: !isHype && valid, refetchInterval: 15_000 },
  });
  if (isHype)
    return {
      token,
      isHype,
      symbol: "HYPE",
      decimals: 18,
      balance: native.data?.value,
      ready: true,
      invalid: false,
    };
  const symbol = reads.data?.[0]?.result as string | undefined;
  const decimals = reads.data?.[1]?.result as number | undefined;
  const balance = address ? (reads.data?.[2]?.result as bigint | undefined) : undefined;
  const loaded = reads.isFetched;
  return {
    token,
    isHype,
    symbol: symbol ?? "",
    decimals: decimals ?? 18,
    balance,
    ready: valid && decimals != null,
    invalid: !valid || (loaded && decimals == null),
  };
}
