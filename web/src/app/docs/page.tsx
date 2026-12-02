import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Drip does",
      body: (
        <p>
          Drip runs recurring buys (dollar-cost averaging) of any coin launched on Montra on Elysium (chain {ELYSIUM.id}). You deposit HYPE and choose how much to spend per buy and
          how often. Each buy goes through the coin&apos;s own Uniswap v4 pool and the tokens land straight in your wallet.
        </p>
      ),
    },
    {
      id: "plan",
      title: "Starting a plan",
      body: (
        <Bullets
          items={[
            <>
              Open a coin, pick an amount per buy, how often (hourly, every 4 hours, daily or weekly) and how many buys to fund. The deposit is that many buys plus their bounties.
            </>,
            <>The first buy is due straight away; each later one is due one interval after the last one ran.</>,
            <>
              Optional price cap: buys pause while the coin costs more than the cap allows (for example +50% above the price when you started), and resume when it comes back down.
            </>,
            <>Top up any time to keep it going, or stop it to get back everything left. Plans that run out simply wait for a top-up.</>,
          ]}
        />
      ),
    },
    {
      id: "run",
      title: "Running buys and bounties",
      body: (
        <Bullets
          items={[
            <>
              Each plan pays a small HYPE bounty per buy. The home page lists every buy that&apos;s due; pressing Run makes the buy for the plan&apos;s owner and pays you the
              bounty.
            </>,
            <>The runner can&apos;t change anything about the buy: the amount, the price cap and where the tokens go are fixed by the plan.</>,
            <>
              A buy runs when someone runs it, so it may happen a little after it&apos;s due. A bigger bounty makes that quicker. Montra pools only take a swap whole; a buy the
              pool can&apos;t take waits.
            </>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          Drip charges 0.25% (capped at 1%) of each buy&apos;s HYPE. Half of it goes to the coin&apos;s creator, who can claim it any time; the rest goes to the fee vault, which
          sends it only to the treasury. The pool takes its own fee too. ${t} is Drip&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Drip", SITE.addresses.drip],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers and keepers",
      body: (
        <p>
          Start with <span className="num">start(coin, perBuy, interval, bounty, minRate)</span>, sending the deposit; <span className="num">minRate</span> is the least tokens per
          1e18 HYPE swapped (0 = no cap). Owners can <span className="num">topUp</span>, <span className="num">change</span>, <span className="num">withdraw</span> and{" "}
          <span className="num">stop</span>. Check with <span className="num">check(id)</span>, which reverts <span className="num">CheckResult(ready, out)</span> (call it with
          eth_call), then <span className="num">run(id)</span>. Read with <span className="num">planCount</span>, <span className="num">getPlans(ids)</span>,{" "}
          <span className="num">plansOf(owner)</span>, <span className="num">plansForCoin(coin)</span>. Events: <span className="num">PlanStarted</span>,{" "}
          <span className="num">Bought</span>, <span className="num">PlanStopped</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Recurring buys of any Montra coin. Plans run on a schedule through the coin&apos;s own pool, and anyone can run a due buy for its bounty.</p>}
      sections={sections}
    />
  );
}
