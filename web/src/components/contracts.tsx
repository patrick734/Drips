"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Drip", a.drip],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Your deposit sits in the Drip contract until it's spent on buys or you take it back. Only you can top up, change or stop your plan, and stopping refunds everything left.",
    "A buy can run once it's due, through the coin's own Montra pool only, all at once, and the tokens go straight to your wallet. A plan with a price cap waits while the coin costs more than the cap allows.",
    "Anyone can run a due buy and is paid the bounty you set; they can't change the amount, the price cap or where the tokens go.",
    "Drip's fee (0.25% at launch, never more than 1%) comes out of each buy's HYPE. Half of it (adjustable) goes to the coin's creator, read from the coin; the rest to the fee vault. The pool charges its own fee too.",
    "The team can change the fee within its cap and the creator's share, nothing else. It can't touch plans, deposits or earnings.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
