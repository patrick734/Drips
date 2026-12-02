# Drip ($DRIP)

Recurring buys (dollar-cost averaging) of any coin launched on Montra on **Elysium mainnet** (chain 99901). You deposit
HYPE and choose how much to spend per buy and how often. When a buy is due, anyone can run it through the coin's own
Uniswap v4 pool and collect the small bounty you set, and the tokens go straight to your wallet.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Drip`, `DripFeeVault`, tests (incl. a fuzz test and a fork test on a live Montra pool), deploy and verify scripts |
| `web/` | Next.js site: start a plan on any coin (amount, schedule, number of buys, price cap, bounty), a due-now board, running plans, my plans, creator earnings, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Plans.** `start(coin, perBuy, interval, bounty, minRate)` with the deposit as `msg.value` (at least one buy plus its
  bounty).
  - `interval` is 1 minute to 365 days, and the first buy is due straight away.
  - `minRate` is an optional price cap: the least tokens per 1e18 HYPE swapped, after the fee. 0 means no cap.
- **Running.** `run(id)` can be called by anyone once a buy is due and funded.
  - It swaps `perBuy` (minus the fee) through the coin's Montra pool (HYPE is currency0, Montra's hook, dynamic fee,
    tick spacing 200), all at once. The tokens go to the plan's owner, and the caller gets the bounty.
  - It reverts with `NotDue`, `Underfunded`, `TooExpensive(out, minOut)` (above the cap) or `PartialFill`.
  - The next buy is due one interval after this one runs.
- **Owners** can `topUp`, `change` (amount, interval, bounty, cap), `withdraw` part of the balance, or `stop` the plan
  for a refund of everything left.
- **Checking.** `check(id)` reverts with `CheckResult(ready, out)` (use `eth_call`); `quoteFor(coin, amountIn)` reverts
  with the raw pool output the same way.
- **The fee.** `feeBps` (0.25% at launch, capped at 1%) comes out of each buy's HYPE.
  - `creatorShareBps` of it (50% at launch) is credited to the coin's `creator()`, and the rest goes to the fee vault.
  - Creators `claim` whenever they like, and anyone can trigger a claim, which always pays the creator.
- **Reading.** `planCount`, `getPlans(ids)`, `plansOf(owner)` and `plansForCoin(coin)`; events `PlanStarted`,
  `Bought`, `ToppedUp`, `PlanChanged`, `Withdrawn` and `PlanStopped`.
- **Owner of the contract:** can change the fee within its cap and the creator share, nothing else. It can't touch
  plans, deposits or earnings.

## Tests

```bash
cd contracts && npm install && forge test        # 6 tests incl. a fuzz test: HYPE always adds up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract DripFork -vv   # real $ROOM pool
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, two 0.5 HYPE buys of $ROOM a day apart got 11.31M and then 11.06M tokens (the first buy moved the price).

The site was also tested end to end on a fork of Elysium with $ROOM, using a browser wallet:
- starting a 0.5 HYPE hourly plan (5 buys, +50% price cap; deposit 2.51 HYPE) and a 0.1 HYPE daily plan with no cap;
- a second wallet ran both first buys from the home page's "Due now" board and was paid the bounties, and the tokens
  went straight to the planner;
- the creator's share was credited;
- after an hour, someone bought 100 HYPE of $ROOM: the capped plan's next buy was held back by the contract (it would
  have got 1.05M tokens instead of about 11.3M), and the page showed it waiting on its price cap;
- topping up one plan and stopping the other, with the 0.408 HYPE left refunded;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`. The pool settings default to Montra's.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <drip>`.
3. **Fill in `web/src/config/site.ts`** (`drip`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $DRIP**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $DRIP launches**: set `addresses.token`. Its own page is then `/coin/<token>`.
