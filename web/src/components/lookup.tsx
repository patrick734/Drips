"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress } from "viem";
import { Section } from "./ui";

/** Open any coin's page by its address to start a plan on it. */
export function Lookup() {
  const router = useRouter();
  const [coin, setCoin] = useState("");
  return (
    <Section id="start" index="01" title="Start a plan">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={coin}
          onChange={(e) => setCoin(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && isAddress(coin) && router.push(`/coin/${coin}`)}
          placeholder="0x… any coin launched on Montra"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={() => router.push(`/coin/${coin}`)} disabled={!isAddress(coin)} className="btn btn-gold h-12 sm:w-48">
          Open
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">Paste a coin&apos;s address to set up recurring buys of it, and to see the plans already buying it.</p>
    </Section>
  );
}
