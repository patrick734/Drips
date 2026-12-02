/**
 * Every setting for the Drip site lives here. Until Drip's address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Drip",
    ticker: "DRIP",
    tagline: "Recurring buys of any Montra coin on Elysium. Set an amount and a schedule; each buy goes through the coin's own pool straight to your wallet.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    drip: "0x9d9534Eee39233c7ce0E8b77a763e52A667698F3" as `0x${string}` | "",
    feeVault: "0xFd263140B27535B46cb6Fe792625bbb39c62d678" as `0x${string}` | "",
    /** The $DRIP token, once launched on Montra. */
    token: "0xf68b183480c6f87d4a1d8b6dbd144162a91410dd" as `0x${string}` | "",
  },
  /** Block Drip was deployed at. */
  deployBlock: 15566435,

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks for the HYPE spent per buy. */
  perBuys: ["0.05", "0.1", "0.5", "1"],
  /** Quick picks for how often to buy: [label, seconds]. */
  intervals: [
    ["Hourly", 3600],
    ["Every 4h", 14_400],
    ["Daily", 86_400],
    ["Weekly", 604_800],
  ] as const,
  /** Quick picks for how many buys to fund up front. */
  buyCounts: [5, 10, 30],
  /** Quick picks for the price cap, in percent above today's price (0 = no cap). */
  priceCaps: [25, 50, 100, 0],
  /** Quick picks for the bounty paid to whoever runs each buy, in HYPE. */
  bounties: ["0.001", "0.002", "0.005"],
  /** How many of the latest plans the "due now" board checks. */
  boardSize: 60,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://drip.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Drip's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.drip);
