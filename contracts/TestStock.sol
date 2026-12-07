// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

/// Test-only stock token for Base Sepolia. It has no value and no backing.
/// It copies the parts of Coinbase B20 stocks that apps must handle:
/// a WAD multiplier (1e18 = 1.0) that turns raw balances into shares,
/// so dividends and splits change share counts without changing balances.
/// Anyone can take a few free test shares from the faucet.
contract TestStock {
    string public name;
    string public symbol;
    string public underlying;
    uint8 public constant decimals = 18;
    uint256 public constant WAD = 1e18;
    uint256 public constant FAUCET_AMOUNT = 5e18;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    address public owner;
    uint256 public totalSupply;
    uint256 public uiMultiplier = WAD;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public lastFaucet;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event UIMultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier);

    constructor(string memory name_, string memory symbol_, string memory underlying_) {
        name = name_;
        symbol = symbol_;
        underlying = underlying_;
        owner = msg.sender;
    }

    function WAD_PRECISION() external pure returns (uint256) {
        return WAD;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            require(allowed >= value, "allowance");
            allowance[from][msg.sender] = allowed - value;
        }
        _move(from, to, value);
        return true;
    }

    /// Free test shares, at most once an hour per wallet.
    function faucet() external {
        require(block.timestamp >= lastFaucet[msg.sender] + FAUCET_COOLDOWN, "wait");
        lastFaucet[msg.sender] = block.timestamp;
        totalSupply += FAUCET_AMOUNT;
        balanceOf[msg.sender] += FAUCET_AMOUNT;
        emit Transfer(address(0), msg.sender, FAUCET_AMOUNT);
    }

    /// Owner can simulate a dividend or split, like Coinbase raising the multiplier.
    function setUIMultiplier(uint256 next) external {
        require(msg.sender == owner, "owner");
        require(next > 0, "zero");
        emit UIMultiplierUpdated(uiMultiplier, next);
        uiMultiplier = next;
    }

    function balanceOfUI(address account) external view returns (uint256) {
        return balanceOf[account] * uiMultiplier / WAD;
    }

    function totalSupplyUI() external view returns (uint256) {
        return totalSupply * uiMultiplier / WAD;
    }

    function toUIAmount(uint256 raw) external view returns (uint256) {
        return raw * uiMultiplier / WAD;
    }

    function fromUIAmount(uint256 ui) external view returns (uint256) {
        return ui * WAD / uiMultiplier;
    }

    function _move(address from, address to, uint256 value) private {
        require(to != address(0), "to");
        uint256 have = balanceOf[from];
        require(have >= value, "balance");
        balanceOf[from] = have - value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}
