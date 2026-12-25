// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {AttestoryFees} from "../src/AttestoryFees.sol";
import {AttestoryOpening} from "../src/AttestoryOpening.sol";
import {AttestoryToken} from "../src/AttestoryToken.sol";
import {ExactInputSingleParams, IPermit2, IPoolManager, IUniversalRouter, PoolKey, SwapParams} from "../src/IUniswapV4.sol";

interface IQuoter {
    struct Params {
        PoolKey poolKey;
        bool zeroForOne;
        uint128 exactAmount;
        bytes hookData;
    }

    function quoteExactInputSingle(Params memory params) external returns (uint256 amountOut, uint256 gasEstimate);
    function quoteExactOutputSingle(Params memory params) external returns (uint256 amountIn, uint256 gasEstimate);
}

interface IPositions {
    function nextTokenId() external view returns (uint256);
    function ownerOf(uint256 id) external view returns (address);
    function getPositionLiquidity(uint256 id) external view returns (uint128);
    function modifyLiquidities(bytes calldata unlockData, uint256 deadline) external payable;
}

/// Runs against the real Uniswap v4 contracts on a fork of Robinhood Chain; skipped on any other chain.
contract AttestoryOpeningForkTest is Test {
    IUniversalRouter constant ROUTER = IUniversalRouter(0x8876789976dEcBfCbBbe364623C63652db8C0904);
    IQuoter constant QUOTER = IQuoter(0x8Dc178eFB8111BB0973Dd9d722ebeFF267c98F94);
    IPermit2 constant PERMIT2 = IPermit2(0x000000000022D473030F116dDEE9F6B43aC78BA3);
    IPositions constant POSM = IPositions(0x58daec3116aae6D93017bAAea7749052E8a04fA7);
    address constant PM = 0x8366a39CC670B4001A1121B8F6A443A643e40951;
    address constant FEE_WALLET = 0x5F26A7d59C06E9Fa9a969C42E3A089c5fc21De83;
    address constant DEV = 0x6b35c1cAd4748FA711C427DE9dcdcd803BD9a3E0;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    AttestoryFees fees;
    AttestoryToken token;
    PoolKey key;
    uint256 position;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    modifier onFork() {
        if (block.chainid != 4663) {
            vm.skip(true);
            return;
        }
        _;
    }

    function setUp() public {
        if (block.chainid != 4663) return;
        _open(0.1 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    /// The same search the /deploy page does.
    function _salt(address deployer) internal view returns (bytes32 found) {
        address opening = vm.computeCreateAddress(deployer, vm.getNonce(deployer));
        address t = vm.computeCreateAddress(opening, 1);
        bytes32 h = keccak256(abi.encodePacked(type(AttestoryFees).creationCode, abi.encode(PM, t, FEE_WALLET)));
        for (uint256 i;; i++) {
            if (uint160(uint256(keccak256(abi.encodePacked(hex"ff", opening, i, h)))) & 0x3FFF == 0xCC) { found = bytes32(i); break; }
        }
    }

    function _open(uint256 buy) internal {
        bytes32 salt = _salt(DEV);
        position = POSM.nextTokenId();
        vm.deal(DEV, buy);
        vm.prank(DEV);
        AttestoryOpening o = new AttestoryOpening{value: buy}(FEE_WALLET, salt);
        token = o.token();
        fees = o.fees();
        key = PoolKey(address(0), address(token), 0, 60, address(fees));
        assertEq(token.balanceOf(address(o)), 0);
        assertEq(address(o).balance, 0);
    }

    function _swap(address who, bool buy, bool exactIn, uint256 amount, uint256 limit) internal returns (uint256 ethMoved, uint256 tokensMoved) {
        if (!buy) {
            vm.startPrank(who);
            token.approve(address(PERMIT2), type(uint256).max);
            PERMIT2.approve(address(token), address(ROUTER), type(uint160).max, type(uint48).max);
            vm.stopPrank();
        }
        bytes[] memory p = new bytes[](3);
        p[0] = abi.encode(ExactInputSingleParams(key, buy, uint128(amount), uint128(limit), 0, ""));
        (address pay, address get) = buy ? (address(0), address(token)) : (address(token), address(0));
        p[1] = abi.encode(pay, exactIn ? amount : limit);
        p[2] = abi.encode(get, exactIn ? 0 : amount);
        uint256 eth = who.balance;
        uint256 tok = token.balanceOf(who);
        bytes[] memory inputs = new bytes[](2);
        inputs[0] = abi.encode(exactIn ? bytes(hex"060c0f") : bytes(hex"080c0f"), p); // swap, SETTLE_ALL, TAKE_ALL
        inputs[1] = abi.encode(address(0), who, uint256(0)); // SWEEP the ETH left over
        vm.prank(who);
        ROUTER.execute{value: buy ? (exactIn ? amount : limit) : 0}(hex"1004", inputs, block.timestamp);
        ethMoved = buy ? eth - who.balance : who.balance - eth;
        tokensMoved = buy ? token.balanceOf(who) - tok : tok - token.balanceOf(who);
    }

    function _buy(address who, uint256 eth) internal returns (uint256 t) {
        (, t) = _swap(who, true, true, eth, 0);
    }

    function _sell(address who, uint256 t) internal returns (uint256 e) {
        (e,) = _swap(who, false, true, t, 0);
    }

    function test_opening() public onFork {
        assertApproxEqRel(token.balanceOf(DEV), 31_332_000e18, 0.001e18); // 3.13% of the supply for 0.1 ETH
        assertEq(token.balanceOf(DEV) + token.balanceOf(PM) + token.balanceOf(DEAD), 1e27);
        assertLt(token.balanceOf(DEAD), 1e12); // rounding only
        assertEq(DEV.balance, 0);
        assertEq(address(fees).balance, 0.003 ether); // 3% of the first buy
        assertEq(fees.feeWallet(), FEE_WALLET);
    }

    function test_theLiquidityIsBurned() public onFork {
        assertEq(POSM.ownerOf(position), DEAD);
        assertGt(POSM.getPositionLiquidity(position), 0);
        bytes[] memory p = new bytes[](2);
        p[0] = abi.encode(position, uint256(1e18), uint128(0), uint128(0), bytes(""));
        p[1] = abi.encode(address(0), address(token), address(this));
        address[3] memory who = [DEV, FEE_WALLET, address(fees)];
        for (uint256 i; i < 3; i++) {
            vm.prank(who[i]);
            vm.expectRevert();
            POSM.modifyLiquidities(abi.encode(hex"0111", p), block.timestamp); // DECREASE_LIQUIDITY, TAKE_PAIR
        }
    }

    function test_openingWithoutABuy() public onFork {
        _open(0);
        assertEq(token.balanceOf(DEV), 0);
        assertGt(_buy(alice, 0.05 ether), 15_000_000e18);
    }

    function test_aWrongSaltRevertsEverything() public onFork {
        bytes32 bad = bytes32(uint256(_salt(DEV)) + 1);
        vm.deal(DEV, 0.1 ether);
        vm.prank(DEV);
        vm.expectRevert(AttestoryFees.WrongAddressBits.selector);
        new AttestoryOpening{value: 0.1 ether}(FEE_WALLET, bad);
        assertEq(DEV.balance, 0.1 ether);
    }

    /// Each of the four kinds of trade leaves exactly 3% of its ETH side here.
    function test_everyKindOfTradePaysThreePercentInEth() public onFork {
        uint256 b = address(fees).balance;
        uint256 got = _buy(alice, 1 ether);
        assertEq(address(fees).balance - b, 0.03 ether);

        b = address(fees).balance;
        uint256 back = _sell(alice, got / 2);
        assertApproxEqAbs(address(fees).balance - b, back * 3 / 97, 1);

        b = address(fees).balance;
        (uint256 paid, uint256 t) = _swap(alice, true, false, 5_000_000e18, 5 ether);
        assertEq(t, 5_000_000e18);
        assertApproxEqAbs(address(fees).balance - b, paid * 3 / 100, 2);

        b = address(fees).balance;
        (uint256 out,) = _swap(alice, false, false, 0.05 ether, token.balanceOf(alice));
        assertEq(out, 0.05 ether);
        assertApproxEqAbs(address(fees).balance - b, uint256(0.05 ether) * 3 / 97, 1);
        assertEq(token.balanceOf(address(fees)), 0); // never a fee in tokens
    }

    function test_quoterMatchesTheRouter() public onFork {
        (uint256 q,) = QUOTER.quoteExactInputSingle(IQuoter.Params(key, true, 0.2 ether, ""));
        uint256 got = _buy(alice, 0.2 ether);
        assertEq(got, q);
        (q,) = QUOTER.quoteExactInputSingle(IQuoter.Params(key, false, uint128(got), ""));
        assertEq(_sell(alice, got), q);
    }

    function test_collectSendsEverythingToTheFeeWalletWhoeverCalls() public onFork {
        _buy(alice, 2 ether);
        uint256 held = address(fees).balance;
        uint256 before = FEE_WALLET.balance;
        vm.prank(bob);
        assertEq(fees.collect(), held);
        assertEq(FEE_WALLET.balance - before, held);
        assertEq(address(fees).balance, 0);
        assertEq(fees.totalCollected(), held);
        vm.expectRevert(AttestoryFees.NothingToCollect.selector);
        fees.collect();
    }

    /// Even a fee wallet that refuses ETH cannot stop anybody from trading.
    function test_aBrokenFeeWalletDoesNotStopTrades() public onFork {
        vm.etch(FEE_WALLET, hex"60006000fd");
        uint256 got = _buy(alice, 1 ether);
        assertGt(_sell(alice, got), 0);
        vm.expectRevert(AttestoryFees.SendFailed.selector);
        fees.collect();
    }

    function test_onlyThePoolManagerCallsTheHook() public onFork {
        SwapParams memory p = SwapParams(true, -1 ether, 0);
        vm.expectRevert(AttestoryFees.OnlyPoolManager.selector);
        fees.beforeSwap(alice, key, p, "");
        vm.expectRevert(AttestoryFees.OnlyPoolManager.selector);
        fees.afterSwap(alice, key, p, 0, "");
    }

    /// Everybody can always leave, whatever the order and size of the trades.
    function testFuzz_everyHolderCanSellEverything(uint96 one, uint96 two, uint8 part) public onFork {
        uint256 a = _buy(alice, bound(one, 1000, 20 ether));
        uint256 b = _buy(bob, bound(two, 1000, 20 ether));
        uint256 first = a * bound(part, 1, 100) / 100;
        if (first != 0) _sell(alice, first);
        _sell(bob, b);
        if (a > first) _sell(alice, a - first);
        _sell(DEV, token.balanceOf(DEV));
        assertEq(token.balanceOf(alice) + token.balanceOf(bob) + token.balanceOf(DEV), 0);
    }

    function test_launchGas() public onFork {
        bytes32 salt = _salt(DEV);
        vm.deal(DEV, 0.1 ether);
        vm.prank(DEV);
        uint256 g = gasleft();
        new AttestoryOpening{value: 0.1 ether}(FEE_WALLET, salt);
        emit log_named_uint("launch gas without calldata", g - gasleft());
    }
}
