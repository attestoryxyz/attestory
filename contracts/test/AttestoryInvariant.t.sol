// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {AttestoryRegistry as R} from "../src/AttestoryRegistry.sol";

/// Random callers, random order. Every report is copied when filed and compared for the rest of the run.
contract Handler is Test {
    R public immutable reg;
    address[4] public who = [address(0xA1), address(0xA2), address(0xA3), address(0xA4)];
    string[3] public domains = ["one.example", "two.example", "three.example"];
    R.Report[] public copies;
    uint256 public salt;
    mapping(bytes32 => mapping(address => uint256)) public declared;

    constructor(R r) {
        reg = r;
        copies.push();
    }

    function declare(uint8 a, uint8 d) external {
        vm.prank(who[a % 4]);
        reg.declare(domains[d % 3], keccak256(abi.encode(++salt)), 0, 0);
        declared[keccak256(bytes(domains[d % 3]))][who[a % 4]]++;
    }

    function report(uint8 a, uint8 d, uint256 bits, uint256 old) external {
        old = old % (copies.length + 1);
        vm.prank(who[a % 4]);
        try reg.reportDomain(domains[d % 3], 1, (bits % (1 << 18)) | 1, keccak256(abi.encode(++salt)), old) returns (uint256 id) {
            require(id == copies.length, "ids count up");
            copies.push(reg.reportAt(id));
        } catch {}
    }

    function supersede(uint8 a, uint256 x, uint256 y) external {
        vm.prank(who[a % 4]);
        try reg.supersede(x % (copies.length + 1), y % (copies.length + 1)) {} catch {}
    }

    function reply(uint8 a, uint256 x) external {
        uint256 id = x % (copies.length + 1);
        address w = who[a % 4];
        vm.prank(w);
        try reg.reply(id, keccak256(abi.encode(++salt))) {
            require(declared[reg.reportAt(id).subject][w] > 0, "reply without a declaration");
        } catch {}
    }

    function copyOf(uint256 id) external view returns (R.Report memory) {
        return copies[id];
    }

    function filed() external view returns (uint256) {
        return copies.length - 1;
    }
}

contract AttestoryInvariantTest is Test {
    R internal reg;
    Handler internal h;

    function setUp() public {
        reg = new R(9, keccak256("t"));
        h = new Handler(reg);
        targetContract(address(h));
    }

    /// A filed report never changes, apart from its links to a newer or older report.
    function invariant_reportsNeverChange() public view {
        uint256 n = h.filed();
        (, uint256 total,) = reg.counts();
        assertEq(total, n);
        for (uint256 id = 1; id <= n; ++id) {
            R.Report memory a = reg.reportAt(id);
            R.Report memory b = h.copyOf(id);
            assertEq(a.reporter, b.reporter);
            assertEq(a.at, b.at);
            assertEq(a.checklist, b.checklist);
            assertEq(a.subject, b.subject);
            assertEq(a.resultBits, b.resultBits);
            assertEq(a.evidenceHash, b.evidenceHash);
        }
    }

    /// Links are pairs, point forward, and stay with one reporter and one domain, so there are no loops or forks.
    function invariant_supersedeLinksArePairs() public view {
        uint256 n = h.filed();
        for (uint256 id = 1; id <= n; ++id) {
            R.Report memory a = reg.reportAt(id);
            if (a.supersededBy != 0) {
                R.Report memory b = reg.reportAt(a.supersededBy);
                assertGt(a.supersededBy, id);
                assertEq(b.supersedes, id);
                assertEq(b.reporter, a.reporter);
                assertEq(b.subject, a.subject);
            }
            if (a.supersedes != 0) assertEq(reg.reportAt(a.supersedes).supersededBy, id);
        }
    }

    function invariant_declarationVersionsCountCalls() public view {
        for (uint256 d; d < 3; ++d) {
            bytes32 s = keccak256(bytes(h.domains(d)));
            for (uint256 a; a < 4; ++a) assertEq(reg.declarationOf(s, h.who(a)).version, h.declared(s, h.who(a)));
        }
    }

    /// The per-reporter index holds every report exactly once, in order, and agrees with the lookup by evidence hash.
    function invariant_reporterIndexIsComplete() public view {
        uint256 seen;
        for (uint256 d; d < 3; ++d) {
            bytes32 s = keccak256(bytes(h.domains(d)));
            for (uint256 a; a < 4; ++a) {
                (uint256 total, uint256[] memory ids, R.Report[] memory list,) = reg.reportsByPage(s, h.who(a), 0, 100);
                assertEq(total, ids.length);
                seen += total;
                for (uint256 i; i < total; ++i) {
                    assertEq(list[i].reporter, h.who(a));
                    assertEq(list[i].subject, s);
                    if (i != 0) assertLt(ids[i], ids[i - 1]);
                    assertEq(reg.reportIdOf(s, h.who(a), list[i].evidenceHash), ids[i]);
                }
            }
        }
        assertEq(seen, h.filed());
    }

    function invariant_holdsNoEther() public view {
        assertEq(address(reg).balance, 0);
    }
}
