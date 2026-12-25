// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {AttestoryRegistry as R} from "../src/AttestoryRegistry.sol";

/// Runs on a fork of Robinhood Chain: `forge test --match-contract Fork --fork-url <rpc>`. Skipped on any other chain.
contract AttestoryForkTest is Test {
    function test_fullCycleOnTheRealChain() public {
        if (block.chainid != 4663) return vm.skip(true);
        R reg = new R(9, keccak256("t"));
        address service = makeAddr("service");
        address team = makeAddr("team");
        vm.prank(service);
        reg.declare("enclave.example.org", keccak256("e"), keccak256("m"), keccak256("r"));
        vm.prank(team);
        uint256 a = reg.reportDomain("enclave.example.org", 1, 0x55, keccak256("1"), 0);
        vm.prank(service);
        reg.reply(a, keccak256("reply"));
        vm.prank(team);
        uint256 b = reg.reportDomain("enclave.example.org", 1, 0x57, keccak256("2"), a);
        assertEq(reg.reportAt(a).supersededBy, b);
        assertGt(reg.reportAt(a).at, 1_790_000_000);
    }

    /// The EIP-712 domain uses the chain's own id, so a signature made for another chain is useless here.
    function test_separatorUsesTheChainId() public {
        if (block.chainid != 4663) return vm.skip(true);
        R reg = new R(9, keccak256("t"));
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("AttestoryRegistry"),
                keccak256("1"),
                uint256(4663),
                address(reg)
            )
        );
        assertEq(reg.DOMAIN_SEPARATOR(), expected);
    }
}
