import assert from "node:assert/strict";
import { test } from "node:test";
import { getContractAddress } from "viem";
import { BRAND } from "@/config/brand";
import { DEV_WALLET, FEE_WALLET, LAUNCH, LAUNCH_FACTS, POOL_MANAGER } from "@/config/launch";

test("the token address is the one the launch contract created", () => {
  assert.equal(getContractAddress({ from: DEV_WALLET, nonce: 0n }), LAUNCH.opening);
  assert.equal(getContractAddress({ from: LAUNCH.opening as `0x${string}`, nonce: 1n }), BRAND.ca);
});

test("the hook address ends in the rights it needs, and the settings name the wallets in the contract data", () => {
  assert.equal(BigInt(LAUNCH.fees) & 0x3fffn, 0xccn);
  assert.equal(LAUNCH_FACTS.feeWallet, FEE_WALLET);
  assert.equal(LAUNCH_FACTS.poolManager, POOL_MANAGER);
});
