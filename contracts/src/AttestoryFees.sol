// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IPoolManager, PoolKey, SwapParams} from "./IUniswapV4.sol";

/// @title The 3% trading fee of the ETH/ATTESTORY pool
/// @notice A Uniswap v4 hook with one job: 3% of the ETH side of every buy and every sell stays here, and `collect` sends it to
/// `feeWallet`. No owner, no settings. It cannot stop a trade, change the fee, treat one address differently or touch liquidity.
contract AttestoryFees {
    uint256 public constant FEE_PERCENT = 3;
    /// @dev Uniswap reads a hook's rights from the last 14 bits of its address: beforeSwap, afterSwap and their two return values.
    uint160 public constant RIGHTS = 0x00CC;

    IPoolManager public immutable poolManager;
    address public immutable token;
    /// @notice Receives every fee. Fixed at deployment.
    address public immutable feeWallet;

    /// @notice All ETH sent to `feeWallet` so far, in wei.
    uint256 public totalCollected;

    event Collected(address indexed feeWallet, uint256 amount);

    error ZeroAddress();
    error WrongAddressBits();
    error OnlyPoolManager();
    error NothingToCollect();
    error SendFailed();

    constructor(IPoolManager poolManager_, address token_, address feeWallet_) {
        if (address(poolManager_) == address(0) || token_ == address(0) || feeWallet_ == address(0)) revert ZeroAddress();
        if (uint160(address(this)) & 0x3FFF != RIGHTS) revert WrongAddressBits();
        poolManager = poolManager_;
        token = token_;
        feeWallet = feeWallet_;
    }

    receive() external payable {}

    /// @notice Sends all fees held here to `feeWallet`. Anyone may call it; the ETH can go nowhere else.
    function collect() external returns (uint256 amount) {
        amount = address(this).balance;
        if (amount == 0) revert NothingToCollect();
        totalCollected += amount;
        emit Collected(feeWallet, amount);
        (bool sent,) = feeWallet.call{value: amount}("");
        if (!sent) revert SendFailed();
    }

    /// @dev Trades that name the ETH amount: a buy with exactly this much ETH in, a sell for exactly this much ETH out.
    /// The first result half is ETH owed to this contract, on top of what the pool itself trades.
    function beforeSwap(address, PoolKey calldata key, SwapParams calldata p, bytes calldata) external returns (bytes4, int256, uint24) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        uint256 fee;
        if (_ours(key) && p.zeroForOne == (p.amountSpecified < 0)) {
            fee = p.amountSpecified < 0 ? uint256(-p.amountSpecified) * FEE_PERCENT / 100 : _onTop(uint256(p.amountSpecified));
            _take(fee);
        }
        return (this.beforeSwap.selector, int256(fee << 128), 0);
    }

    /// @dev Trades that name the token amount: the ETH side is known only after the swap.
    function afterSwap(address, PoolKey calldata key, SwapParams calldata p, int256 delta, bytes calldata) external returns (bytes4, int128) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        uint256 fee;
        if (_ours(key) && p.zeroForOne != (p.amountSpecified < 0)) {
            int256 eth = delta >> 128; // positive: the trader receives it (sell); negative: the trader pays it (buy)
            fee = eth > 0 ? uint256(eth) * FEE_PERCENT / 100 : _onTop(uint256(-eth));
            _take(fee);
        }
        return (this.afterSwap.selector, int128(int256(fee)));
    }

    /// @dev 3% of the total when `amount` is the other 97%.
    function _onTop(uint256 amount) private pure returns (uint256) {
        return amount * FEE_PERCENT / (100 - FEE_PERCENT);
    }

    function _ours(PoolKey calldata key) private view returns (bool) {
        return key.currency0 == address(0) && key.currency1 == token;
    }

    function _take(uint256 fee) private {
        if (fee != 0) poolManager.take(address(0), address(this), fee);
    }
}
