// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AttestoryFees} from "./AttestoryFees.sol";
import {AttestoryToken} from "./AttestoryToken.sol";
import {ExactInputSingleParams, IPermit2, IPoolManager, IPositionManager, IUniversalRouter, PoolKey} from "./IUniswapV4.sol";

/// @title The one transaction that launches ATTESTORY
/// @notice Its constructor creates the token and AttestoryFees, opens the Uniswap v4 pool with the whole supply, mints the liquidity
/// position straight to the burn address and makes the first buy for the wallet that deploys it. Everything happens or nothing does,
/// so nobody can trade in between. Afterwards this contract has no function that changes anything and holds nothing.
contract AttestoryOpening {
    IPoolManager public constant POOL_MANAGER = IPoolManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);
    IPositionManager public constant POSITION_MANAGER = IPositionManager(0x58daec3116aae6D93017bAAea7749052E8a04fA7);
    IUniversalRouter public constant ROUTER = IUniversalRouter(0x8876789976dEcBfCbBbe364623C63652db8C0904);
    IPermit2 public constant PERMIT2 = IPermit2(0x000000000022D473030F116dDEE9F6B43aC78BA3);
    /// @notice Nobody has the key of this address, so the liquidity can never be taken out.
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;

    int24 public constant TICK_SPACING = 60;
    int24 public constant TICK_LOWER = -887_220;
    /// @notice The opening price: all 1,000,000,000 tokens together are worth 2.9989 ETH.
    int24 public constant TICK_UPPER = 196_260;
    uint160 private constant SQRT_PRICE_LOWER = 4_306_310_044;
    uint160 private constant SQRT_PRICE_OPEN = 1_446_765_894_353_319_399_313_939_355_477_631;

    AttestoryToken public immutable token;
    AttestoryFees public immutable fees;

    event Opened(address indexed token, address indexed fees, address indexed buyer, uint256 ethIn, uint256 tokensOut);

    error WrongOpeningPrice();

    /// @param salt Chosen beforehand so that the address of AttestoryFees ends in the bits Uniswap expects.
    constructor(address feeWallet, bytes32 salt) payable {
        token = new AttestoryToken();
        fees = new AttestoryFees{salt: salt}(POOL_MANAGER, address(token), feeWallet);
        // The pool's own fee is 0: the only fee is the 3% that AttestoryFees takes.
        PoolKey memory key = PoolKey(address(0), address(token), 0, TICK_SPACING, address(fees));
        if (POOL_MANAGER.initialize(key, SQRT_PRICE_OPEN) != TICK_UPPER) revert WrongOpeningPrice();
        _addSupply(key);
        uint256 out = msg.value == 0 ? 0 : _firstBuy(key);
        emit Opened(address(token), address(fees), msg.sender, msg.value, out);
    }

    function _addSupply(PoolKey memory key) private {
        uint256 supply = token.totalSupply();
        // Rounded down, so the pool never asks for more tokens than there are. What rounding leaves over is burned.
        uint256 liquidity = (supply << 96) / (SQRT_PRICE_OPEN - SQRT_PRICE_LOWER);
        token.approve(address(PERMIT2), supply);
        PERMIT2.approve(address(token), address(POSITION_MANAGER), uint160(supply), uint48(block.timestamp));
        bytes[] memory p = new bytes[](2);
        p[0] = abi.encode(key, TICK_LOWER, TICK_UPPER, liquidity, uint128(0), uint128(supply), BURN, bytes(""));
        p[1] = abi.encode(address(0), address(token));
        POSITION_MANAGER.modifyLiquidities(abi.encode(hex"020d", p), block.timestamp); // MINT_POSITION, SETTLE_PAIR
        uint256 rest = token.balanceOf(address(this));
        if (rest != 0) token.transfer(BURN, rest);
        token.approve(address(PERMIT2), 0);
    }

    function _firstBuy(PoolKey memory key) private returns (uint256) {
        bytes[] memory p = new bytes[](3);
        p[0] = abi.encode(ExactInputSingleParams(key, true, uint128(msg.value), 0, 0, ""));
        p[1] = abi.encode(address(0), msg.value);
        p[2] = abi.encode(address(token), msg.sender, uint256(0)); // 0: everything that was bought
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(hex"060c0e", p); // SWAP_EXACT_IN_SINGLE, SETTLE_ALL, TAKE
        ROUTER.execute{value: msg.value}(hex"10", inputs, block.timestamp);
        return token.balanceOf(msg.sender);
    }
}
