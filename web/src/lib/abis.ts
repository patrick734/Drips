import { parseAbi } from "viem";

export { dripAbi } from "./contract-abis";

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function totalSupply() view returns (uint256)",
]);

/** ElyNames: a label's wallet, and a wallet's primary name. */
export const elyResolverAbi = parseAbi(["function resolve(string label) view returns (address)"]);
export const elyReverseAbi = parseAbi(["function nameOf(address account) view returns (string)"]);
/** Montra coins name their creator and link their metadata (name, image) on IPFS. */
export const montraCoinAbi = parseAbi(["function creator() view returns (address)", "function tokenURI() view returns (string)"]);
