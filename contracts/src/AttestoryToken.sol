// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title ATTESTORY token
/// @notice A plain ERC-20 with a fixed supply. No owner, no minting after the constructor, no transfer fee, no pause, no block list.
/// The 3% on buys and sells is the trading fee of the Uniswap v4 pool that AttestoryLaunch opens, not a rule in this token.
contract AttestoryToken {
    string public constant name = "ATTESTORY";
    string public constant symbol = "ATTESTORY";
    uint8 public constant decimals = 18;
    uint256 public constant totalSupply = 1_000_000_000e18;

    string public constant website = "https://attestory.xyz";
    string public constant x = "https://x.com/attestory_xyz";
    string public constant github = "https://github.com/attestoryxyz/attestory";
    /// @notice ERC-7572: a JSON file with the name, the picture and the links.
    string public constant contractURI = "https://attestory.xyz/token.json";

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error ZeroAddress();
    error BalanceTooLow();
    error AllowanceTooLow();

    /// @dev The whole supply goes to the creator, AttestoryLaunch, which puts it into the pool in the same transaction.
    constructor() {
        balanceOf[msg.sender] = totalSupply;
        emit Transfer(address(0), msg.sender, totalSupply);
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < value) revert AllowanceTooLow();
            unchecked {
                allowance[from][msg.sender] = allowed - value;
            }
        }
        _move(from, to, value);
        return true;
    }

    function _move(address from, address to, uint256 value) private {
        if (to == address(0)) revert ZeroAddress();
        uint256 held = balanceOf[from];
        if (held < value) revert BalanceTooLow();
        unchecked {
            balanceOf[from] = held - value;
            balanceOf[to] += value; // cannot overflow: all balances together are the fixed supply
        }
        emit Transfer(from, to, value);
    }
}
