// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {AttestoryRegistry as R} from "../src/AttestoryRegistry.sol";

contract AttestoryRegistryTest is Test {
    R internal reg;
    address internal service = makeAddr("service");
    address internal team = makeAddr("team");
    address internal other = makeAddr("other");
    bytes32 internal constant TEXT = keccak256("checklist");
    bytes32 internal constant A = keccak256("a");
    bytes32 internal constant B = keccak256("b");
    bytes32 internal constant C = keccak256("c");
    string internal constant DOM = "enclave.example.org";
    bytes32 internal sid = keccak256(bytes(DOM));

    function setUp() public {
        vm.warp(1_800_000_000);
        reg = new R(9, TEXT);
    }

    function _declare(address who) internal {
        vm.prank(who);
        reg.declare(DOM, A, B, C);
    }

    function _report(address who, bytes32 ev) internal returns (uint256) {
        vm.prank(who);
        return reg.reportDomain(DOM, 1, 0x155, ev, 0);
    }

    // ---- construction and checklists

    function test_constructorPublishesChecklistOne() public view {
        R.Checklist memory c = reg.checklistAt(1);
        assertEq(c.publisher, address(this));
        assertEq(c.items, 9);
        assertEq(c.textHash, TEXT);
        (uint256 s, uint256 r, uint256 k) = reg.counts();
        assertEq(s, 0);
        assertEq(r, 0);
        assertEq(k, 1);
    }

    function test_constructorRefusesBadInput() public {
        vm.expectRevert(R.BadChecklist.selector);
        new R(0, TEXT);
        vm.expectRevert(R.BadChecklist.selector);
        new R(129, TEXT);
        vm.expectRevert(R.EmptyHash.selector);
        new R(9, 0);
    }

    function test_anyoneAddsAChecklistNobodyChangesOne() public {
        vm.prank(other);
        assertEq(reg.publishChecklist(3, A), 2);
        assertEq(reg.checklistAt(2).publisher, other);
        assertEq(reg.checklistAt(1).textHash, TEXT);
        vm.expectRevert(R.UnknownChecklist.selector);
        reg.checklistAt(0);
        vm.expectRevert(R.UnknownChecklist.selector);
        reg.checklistAt(3);
    }

    // ---- domains

    function test_domainsAccepted() public view {
        string[6] memory ok = ["a.io", "x1.y2.z3", "cloud-api.near.ai", "0.example.com", "xn--bcher-kva.example", "a-b--c.d-e.fg"];
        for (uint256 i; i < ok.length; ++i) assertEq(reg.subjectId(ok[i]), keccak256(bytes(ok[i])));
    }

    function test_domainsRefused() public {
        string[18] memory bad = [
            "", "a.b", "abcd", "localhost", "A.io", "a.IO", "-a.io", "a-.io", "a.-io", "a.io-", ".a.io", "a..io", "a.io.", "a_b.io",
            "a.io/x", "a.io ", unicode"аbc.io", "a:b.io"
        ];
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(R.BadDomain.selector);
            reg.subjectId(bad[i]);
        }
    }

    function test_domainLengthLimits() public {
        bytes memory l63 = new bytes(63);
        for (uint256 i; i < 63; ++i) l63[i] = "a";
        reg.subjectId(string.concat(string(l63), ".io"));
        vm.expectRevert(R.BadDomain.selector);
        reg.subjectId(string.concat(string(l63), "a.io"));
        string memory d253 = string.concat(string(l63), ".", string(l63), ".", string(l63), ".", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
        assertEq(bytes(d253).length, 253);
        reg.subjectId(d253);
        vm.expectRevert(R.BadDomain.selector);
        reg.subjectId(string.concat(d253, "a"));
    }

    function test_openIsIdempotentAndGivesNoRights() public {
        vm.prank(other);
        reg.open(DOM);
        reg.open(DOM);
        (uint256 s,,) = reg.counts();
        assertEq(s, 1);
        assertEq(reg.domainOf(sid), DOM);
        uint256 id = _report(team, A);
        vm.prank(other);
        vm.expectRevert(R.NotADeclarer.selector);
        reg.reply(id, A);
    }

    // ---- declarations

    function test_declareCountsVersionsPerAddress() public {
        vm.expectEmit(true, true, false, true);
        emit R.Declared(sid, service, 1, A, B, C);
        _declare(service);
        _declare(service);
        _declare(other);
        R.Declaration memory d = reg.declarationOf(sid, service);
        assertEq(d.version, 2);
        assertEq(d.at, block.timestamp);
        assertEq(reg.declarationOf(sid, other).version, 1);
        (uint256 total, address[] memory who,) = reg.declarersPage(sid, 0, 10);
        assertEq(total, 2);
        assertEq(who[0], service);
        assertEq(who[1], other);
    }

    function test_strangerCannotTouchSomeoneElsesDeclaration() public {
        _declare(service);
        vm.prank(other);
        reg.declare(DOM, C, 0, 0);
        R.Declaration memory d = reg.declarationOf(sid, service);
        assertEq(d.endpointsHash, A);
        assertEq(d.version, 1);
    }

    function test_declareNeedsEndpointsAllowsEmptyRest() public {
        vm.expectRevert(R.EmptyHash.selector);
        reg.declare(DOM, 0, B, C);
        assertEq(reg.declare(DOM, A, 0, 0), 1);
    }

    // ---- signed declarations

    function _sig(uint256 pk, address who, uint256 nonce, uint256 deadline, bytes32 ep) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 h = keccak256(abi.encode(reg.DECLARE_TYPEHASH(), keccak256(bytes(DOM)), ep, B, C, who, nonce, deadline));
        return vm.sign(pk, keccak256(abi.encodePacked(hex"1901", reg.DOMAIN_SEPARATOR(), h)));
    }

    function test_declareBySig() public {
        (address who, uint256 pk) = makeAddrAndKey("cold");
        uint256 dl = block.timestamp;
        (uint8 v, bytes32 r, bytes32 s) = _sig(pk, who, 0, dl, A);
        vm.prank(other);
        assertEq(reg.declareBySig(DOM, A, B, C, who, dl, v, r, s), 1);
        assertEq(reg.declarationOf(sid, who).version, 1);
        assertEq(reg.declarationOf(sid, other).version, 0);
        // replay
        vm.expectRevert(R.BadSignature.selector);
        reg.declareBySig(DOM, A, B, C, who, dl, v, r, s);
    }

    function test_declareBySigRefusals() public {
        (address who, uint256 pk) = makeAddrAndKey("cold");
        uint256 dl = block.timestamp + 10;
        (uint8 v, bytes32 r, bytes32 s) = _sig(pk, who, 0, dl, A);
        vm.expectRevert(R.BadSignature.selector); // other contents
        reg.declareBySig(DOM, B, B, C, who, dl, v, r, s);
        vm.expectRevert(R.BadSignature.selector); // other declarer
        reg.declareBySig(DOM, A, B, C, other, dl, v, r, s);
        vm.expectRevert(R.BadSignature.selector); // zero declarer with a signature that recovers to zero
        reg.declareBySig(DOM, A, B, C, address(0), dl, 99, r, s);
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        vm.expectRevert(R.BadSignature.selector); // the mirrored signature
        reg.declareBySig(DOM, A, B, C, who, dl, v == 27 ? 28 : 27, r, bytes32(n - uint256(s)));
        vm.warp(dl + 1);
        vm.expectRevert(R.Expired.selector);
        reg.declareBySig(DOM, A, B, C, who, dl, v, r, s);
        assertEq(reg.nonces(who), 0);
        vm.warp(dl); // the last valid second
        reg.declareBySig(DOM, A, B, C, who, dl, v, r, s);
        assertEq(reg.nonces(who), 1);
    }

    function test_signatureDoesNotCrossChains() public {
        (address who, uint256 pk) = makeAddrAndKey("cold");
        (uint8 v, bytes32 r, bytes32 s) = _sig(pk, who, 0, block.timestamp, A);
        vm.chainId(999);
        vm.expectRevert(R.BadSignature.selector);
        reg.declareBySig(DOM, A, B, C, who, block.timestamp, v, r, s);
    }

    // ---- reports

    function test_reportStoresEverything() public {
        reg.open(DOM);
        vm.expectEmit(true, true, true, true);
        emit R.Reported(1, sid, team, 1, 0x155, A);
        vm.prank(team);
        uint256 id = reg.report(sid, 1, 0x155, A);
        R.Report memory r = reg.reportAt(id);
        assertEq(r.reporter, team);
        assertEq(r.at, block.timestamp);
        assertEq(r.subject, sid);
        assertEq(r.evidenceHash, A);
        assertEq(reg.itemState(id, 0), 1);
        assertEq(reg.itemState(id, 5), 0);
        vm.expectRevert(R.BitsOutOfRange.selector);
        reg.itemState(id, 9);
    }

    function test_reportRefusals() public {
        vm.expectRevert(R.UnknownSubject.selector);
        reg.report(sid, 1, 1, A);
        reg.open(DOM);
        vm.expectRevert(R.UnknownChecklist.selector);
        reg.report(sid, 0, 1, A);
        vm.expectRevert(R.UnknownChecklist.selector);
        reg.report(sid, 2, 1, A);
        vm.expectRevert(R.EmptyResult.selector);
        reg.report(sid, 1, 0, A);
        vm.expectRevert(R.BitsOutOfRange.selector);
        reg.report(sid, 1, 1 << 18, A);
        vm.expectRevert(R.EmptyHash.selector);
        reg.report(sid, 1, 1, 0);
        reg.report(sid, 1, 3 << 16, A);
        vm.expectRevert(R.AlreadyReported.selector);
        reg.report(sid, 1, 1, A);
    }

    function test_fullWidthChecklist() public {
        reg.publishChecklist(128, A);
        reg.open(DOM);
        uint256 id = reg.report(sid, 2, type(uint256).max, A);
        assertEq(reg.itemState(id, 127), 3);
    }

    function test_sameEvidenceFromTwoReportersIsFine() public {
        _report(team, A);
        _report(other, A);
        (uint256 total, uint256[] memory ids,,) = reg.reportsPage(sid, 0, 10);
        assertEq(total, 2);
        assertEq(ids[0], 2, "newest first");
    }

    // ---- supersede

    function test_supersedeKeepsTheOldReport() public {
        uint256 a = _report(team, A);
        uint256 b = _report(team, B);
        vm.expectEmit(true, true, true, true);
        emit R.Superseded(a, b, team);
        vm.prank(team);
        reg.supersede(a, b);
        assertEq(reg.reportAt(a).supersededBy, b);
        assertEq(reg.reportAt(b).supersedes, a);
        assertEq(reg.reportAt(a).evidenceHash, A);
        assertEq(reg.reportAt(a).resultBits, 0x155);
    }

    function test_supersedeBySomeoneElseIsRefused() public {
        uint256 a = _report(team, A);
        uint256 b = _report(team, B);
        uint256 c = _report(other, C);
        vm.startPrank(other);
        vm.expectRevert(R.NotTheReporter.selector);
        reg.supersede(a, b);
        vm.expectRevert(R.NotTheReporter.selector);
        reg.supersede(a, c);
        vm.stopPrank();
        vm.prank(team);
        vm.expectRevert(R.NotTheReporter.selector);
        reg.supersede(b, c);
    }

    function test_supersedeRefusals() public {
        uint256 a = _report(team, A);
        uint256 b = _report(team, B);
        uint256 c = _report(team, C);
        vm.startPrank(team);
        uint256 z = reg.reportDomain("other.example", 1, 1, A, 0);
        vm.expectRevert(R.DifferentSubject.selector);
        reg.supersede(a, z);
        vm.expectRevert(R.OrderReversed.selector);
        reg.supersede(b, a);
        vm.expectRevert(R.OrderReversed.selector);
        reg.supersede(a, a);
        vm.expectRevert(R.UnknownReport.selector);
        reg.supersede(0, a);
        vm.expectRevert(R.UnknownReport.selector);
        reg.supersede(a, 99);
        reg.supersede(a, c);
        vm.expectRevert(R.AlreadySuperseded.selector);
        reg.supersede(a, b);
        vm.expectRevert(R.AlreadySuperseded.selector);
        reg.supersede(b, c);
        vm.stopPrank();
    }

    function test_reportDomainReplacesInOneCall() public {
        uint256 a = _report(team, A);
        vm.prank(team);
        uint256 b = reg.reportDomain(DOM, 1, 2, B, a);
        assertEq(reg.reportAt(a).supersededBy, b);
        vm.prank(other);
        vm.expectRevert(R.NotTheReporter.selector);
        reg.reportDomain(DOM, 1, 2, C, b);
        (, uint256 n,) = reg.counts();
        assertEq(n, 2, "a refused replacement files nothing");
    }

    // ---- replies

    function test_replyFromTheDeclarer() public {
        _declare(service);
        uint256 id = _report(team, A);
        vm.expectEmit(true, true, false, true);
        emit R.Replied(id, service, 0, B);
        vm.prank(service);
        reg.reply(id, B);
        (uint256 total, R.Reply[] memory list) = reg.repliesPage(id, 0, 10);
        assertEq(total, 1);
        assertEq(list[0].from, service);
        assertEq(list[0].replyHash, B);
        (,,, uint256[] memory counts) = reg.reportsPage(sid, 0, 10);
        assertEq(counts[0], 1);
    }

    function test_replyFromAnotherAddressIsRefused() public {
        _declare(service);
        uint256 id = _report(team, A);
        vm.prank(other);
        vm.expectRevert(R.NotADeclarer.selector);
        reg.reply(id, B);
        vm.prank(team);
        vm.expectRevert(R.NotADeclarer.selector);
        reg.reply(id, B);
        // declaring for another domain does not help
        vm.startPrank(other);
        reg.declare("other.example", A, 0, 0);
        vm.expectRevert(R.NotADeclarer.selector);
        reg.reply(id, B);
        vm.stopPrank();
    }

    function test_replyLimitIsPerAddress() public {
        _declare(service);
        _declare(other);
        uint256 id = _report(team, A);
        vm.startPrank(service);
        for (uint256 i; i < 8; ++i) reg.reply(id, B);
        vm.expectRevert(R.TooManyReplies.selector);
        reg.reply(id, B);
        vm.stopPrank();
        vm.prank(other);
        reg.reply(id, B);
        vm.prank(service);
        vm.expectRevert(R.EmptyHash.selector);
        reg.reply(id, 0);
        vm.prank(service);
        vm.expectRevert(R.UnknownReport.selector);
        reg.reply(7, B);
    }

    // ---- pages and money

    function test_pages() public {
        for (uint256 i; i < 105; ++i) _report(team, keccak256(abi.encode(i)));
        (uint256 total, uint256[] memory ids,,) = reg.reportsPage(sid, 0, 1000);
        assertEq(total, 105);
        assertEq(ids.length, 100);
        assertEq(ids[0], 105);
        (, ids,,) = reg.reportsPage(sid, 100, 1000);
        assertEq(ids.length, 5);
        assertEq(ids[4], 1);
        (, ids,,) = reg.reportsPage(sid, 105, type(uint256).max);
        assertEq(ids.length, 0);
        (, ids,,) = reg.reportsPage(sid, type(uint256).max, type(uint256).max);
        assertEq(ids.length, 0);
        (bytes32[] memory s, string[] memory d) = reg.subjectsPage(0, 5);
        assertEq(s[0], sid);
        assertEq(d[0], DOM);
    }

    function test_takesNoEther() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(reg).call{value: 1}("");
        assertFalse(ok);
        (ok,) = address(reg).call{value: 1}(abi.encodeCall(reg.open, (DOM)));
        assertFalse(ok);
    }

    // ---- entries that matter stay in reach, whatever else is written about the domain

    function _one(address a) internal pure returns (address[] memory l) {
        l = new address[](1);
        l[0] = a;
    }

    /// 50 declarations by strangers come first; the address the domain lists is still found, and can answer.
    function test_floodOfDeclarationsHidesNothing() public {
        for (uint160 i = 1; i <= 50; ++i) _declare(address(0xF000 + i));
        _declare(service);
        (uint256 total, address[] memory who,) = reg.declarersPage(sid, 0, 50);
        assertEq(total, 51);
        for (uint256 i; i < who.length; ++i) assertTrue(who[i] != service, "a plain first page misses it");
        address[] memory ask = new address[](2);
        (ask[0], ask[1]) = (service, team);
        R.Declaration[] memory d = reg.declarationsOf(sid, ask);
        assertEq(d[0].version, 1);
        assertEq(d[0].endpointsHash, A);
        assertEq(d[1].version, 0, "never declared");
        uint256 id = _report(team, A);
        vm.prank(service);
        reg.reply(id, B);
    }

    /// 150 reports by a stranger follow the team's two; both are still found, newest first.
    function test_floodOfReportsHidesNothing() public {
        uint256 a = _report(team, A);
        uint256 b = _report(team, B);
        for (uint256 i; i < 150; ++i) _report(other, keccak256(abi.encode(i)));
        (, uint256[] memory newest,,) = reg.reportsPage(sid, 0, 25);
        for (uint256 i; i < newest.length; ++i) assertGt(newest[i], b, "a plain first page misses it");
        (uint256 total, uint256[] memory ids, R.Report[] memory list, uint256[] memory replies) = reg.reportsByPage(sid, team, 0, 25);
        assertEq(total, 2);
        assertEq(ids[0], b);
        assertEq(ids[1], a);
        assertEq(list[0].reporter, team);
        assertEq(list[1].evidenceHash, A);
        assertEq(replies[0], 0);
        (total, ids,,) = reg.reportsByPage(sid, other, 100, 1000);
        assertEq(total, 150);
        assertEq(ids.length, 50);
        assertEq(ids[49], 3);
        (total, ids,,) = reg.reportsByPage(sid, service, 0, 25);
        assertEq(total + ids.length, 0);
        assertEq(reg.reportIdOf(sid, team, A), a);
        assertEq(reg.reportIdOf(sid, other, A), 0);
        assertEq(reg.reportIdOf(keccak256("x"), team, A), 0);
    }

    /// 7 strangers use all 8 of their replies first; the service's replies are still found.
    function test_floodOfRepliesHidesNothing() public {
        _declare(service);
        uint256 id = _report(team, A);
        for (uint160 i = 1; i <= 7; ++i) {
            address s = address(0xF000 + i);
            _declare(s);
            for (uint256 j; j < 8; ++j) {
                vm.prank(s);
                reg.reply(id, C);
            }
        }
        vm.startPrank(service);
        reg.reply(id, A);
        reg.reply(id, B);
        vm.stopPrank();
        (uint256 total, R.Reply[] memory page) = reg.repliesPage(id, 0, 50);
        assertEq(total, 58);
        for (uint256 i; i < page.length; ++i) assertTrue(page[i].from != service, "a plain first page misses it");
        R.Reply[] memory mine = reg.repliesFrom(id, _one(service));
        assertEq(mine.length, 2);
        assertEq(mine[0].from, service);
        assertEq(mine[0].replyHash, A);
        assertEq(mine[1].replyHash, B);
        assertEq(reg.repliesBy(id, service), 2);
        assertEq(reg.repliesFrom(id, _one(team)).length, 0);
        assertEq(reg.repliesFrom(id, new address[](0)).length, 0);
    }

    // ---- fuzz

    function testFuzz_bitsRoundTrip(uint256 bits, uint8 items) public {
        items = uint8(bound(items, 1, 128));
        uint256 width = 2 * uint256(items);
        if (width < 256) bits &= (uint256(1) << width) - 1;
        vm.assume(bits != 0);
        reg.publishChecklist(items, A);
        reg.open(DOM);
        uint256 id = reg.report(sid, 2, bits, A);
        uint256 back;
        for (uint256 i; i < items; ++i) back |= uint256(reg.itemState(id, i)) << (2 * i);
        assertEq(back, bits);
    }

    function testFuzz_bitsAboveTheListAreRefused(uint256 bits, uint8 items) public {
        items = uint8(bound(items, 1, 127));
        vm.assume(bits >> (2 * uint256(items)) != 0);
        reg.publishChecklist(items, A);
        reg.open(DOM);
        vm.expectRevert(R.BitsOutOfRange.selector);
        reg.report(sid, 2, bits, A);
    }

    /// The rule written a second way: split into labels, check each.
    function testFuzz_domainRule(bytes memory raw) public view {
        bytes memory set = "abz019-.A_/ ";
        bytes memory d = new bytes(raw.length % 24);
        for (uint256 i; i < d.length; ++i) d[i] = set[uint8(raw[i]) % set.length];
        (bool ok,) = address(reg).staticcall(abi.encodeCall(reg.subjectId, (string(d))));
        assertEq(ok, _reference(d));
    }

    function _reference(bytes memory d) internal pure returns (bool) {
        if (d.length < 4) return false;
        uint256 labels;
        uint256 from;
        for (uint256 i; i <= d.length; ++i) {
            if (i < d.length && d[i] != ".") continue;
            if (i == from || d[from] == "-" || d[i - 1] == "-") return false;
            for (uint256 j = from; j < i; ++j) {
                uint8 c = uint8(d[j]);
                if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c == 45)) return false;
            }
            from = i + 1;
            ++labels;
        }
        return labels >= 2;
    }

    function testFuzz_onlyTheSignerCounts(uint256 pk, address claimed) public {
        pk = bound(pk, 1, 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364140);
        vm.assume(claimed != vm.addr(pk));
        (uint8 v, bytes32 r, bytes32 s) = _sig(pk, claimed, 0, block.timestamp, A);
        vm.expectRevert(R.BadSignature.selector);
        reg.declareBySig(DOM, A, B, C, claimed, block.timestamp, v, r, s);
    }
}
