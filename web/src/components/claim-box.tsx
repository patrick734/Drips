"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Address } from "viem";
import { usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE } from "@/config/site";
import { drip } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt } from "@/lib/format";
import { confirmed, explain, useReadyWallet } from "@/lib/hooks";

/** A creator's earnings from Drip, and the button that sends them (anyone can press it; it always pays the creator). */
export function ClaimBox({ creator, mine }: { creator: Address; mine: boolean }) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const q = { enabled: IS_LIVE, refetchInterval: 10_000 };
  const owed = useReadContract({
    ...drip,
    functionName: "owed",
    args: [creator],
    query: q,
  });
  const earned = useReadContract({
    ...drip,
    functionName: "earned",
    args: [creator],
    query: q,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);
  const o = (owed.data as bigint | undefined) ?? 0n;
  const claim = async () => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await writeContractAsync({
        ...drip,
        functionName: "claim",
        args: [creator],
      });
      setBusy("Sending…");
      await confirmed(pc!, hash);
      setMsg({
        text: `Sent ${fmt(o)} HYPE to ${mine ? "your wallet" : "the creator"}.`,
        tx: hash,
      });
      await qc.invalidateQueries();
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-2">
      <div className="num flex items-baseline justify-between text-[13px]">
        <span className="text-muted">Ready to claim</span>
        <b className="text-[18px] text-gold">{fmt(o)} HYPE</b>
      </div>
      <div className="num flex items-baseline justify-between text-[12px]">
        <span className="text-muted">Earned in all</span>
        <span className="text-soft">{fmt((earned.data as bigint | undefined) ?? 0n)} HYPE</span>
      </div>
      <button onClick={() => void claim()} disabled={!!busy || o === 0n} className="btn btn-gold h-10 w-full">
        {busy ?? (mine ? "Claim to my wallet" : "Send it to the creator")}
      </button>
      {msg && (
        <p className="num text-[12px] text-soft">
          {msg.text}{" "}
          {msg.tx && (
            <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
              tx ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}
