import { DueBoard, MyPlans } from "@/components/boards";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Recurring buys on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Buy a little. <span className="text-gold">Every day.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Set up recurring buys of any coin launched on Montra: how much HYPE per buy, how often, and how many. Each buy goes through the coin&apos;s own pool and the tokens land
            straight in your wallet. Anyone can run a due buy for a small bounty, and you can top up or stop for a refund any time.
          </p>
        </div>
        <Lookup />
        <DueBoard index="02" />
        <MyPlans index="04" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
