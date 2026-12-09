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
    /// The factory that created this token. It can hand out faucet claims for a wallet.
    address public minter;
    uint256 public totalSupply;
    uint256 public uiMultiplier = WAD;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public lastFaucet;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event UIMultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier);

    constructor(string memory name_, string memory symbol_, string memory underlying_, address owner_) {
        name = name_;
        symbol = symbol_;
        underlying = underlying_;
        owner = owner_ == address(0) ? msg.sender : owner_;
        minter = msg.sender;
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
        _drip(msg.sender);
    }

    /// The factory claims on a wallet's behalf, so creating a token and claiming is one transaction.
    function faucetFor(address who) external {
        require(msg.sender == minter, "minter");
        _drip(who);
    }

    /// The factory mints shares the vault bought. Test-only: there is no real backing.
    function mint(address to, uint256 raw) external {
        require(msg.sender == minter, "minter");
        require(to != address(0), "to");
        totalSupply += raw;
        balanceOf[to] += raw;
        emit Transfer(address(0), to, raw);
    }

    function _drip(address who) private {
        require(block.timestamp >= lastFaucet[who] + FAUCET_COOLDOWN, "wait");
        lastFaucet[who] = block.timestamp;
        totalSupply += FAUCET_AMOUNT;
        balanceOf[who] += FAUCET_AMOUNT;
        emit Transfer(address(0), who, FAUCET_AMOUNT);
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

/// Creates one TestStock per stock ticker, on demand. Anyone can create a missing one,
/// so a club creator gets a test token for whatever stock they pair with.
/// The factory owner keeps multiplier control of every token it creates.
contract TestStockFactory {
    address public owner;
    /// The StockVault allowed to buy shares. Test USDC it pays sits in this factory.
    address public vault;
    mapping(bytes32 => address) public tokenOf;
    address[] public tokens;

    event Created(string underlying, address indexed token, address indexed by);

    constructor() {
        owner = msg.sender;
    }

    function setVault(address vault_) external {
        require(msg.sender == owner, "owner");
        vault = vault_;
    }

    /// Called by the vault after it sends test USDC here: mints `uiShares` of the stock to `to`.
    function buy(string calldata underlying_, address to, uint256 uiShares) external returns (address token) {
        require(msg.sender == vault && vault != address(0), "vault");
        token = tokenOf[keccak256(bytes(underlying_))];
        if (token == address(0)) token = create(underlying_);
        TestStock(token).mint(to, TestStock(token).fromUIAmount(uiShares));
    }

    /// Owner can move test USDC the vault paid in.
    function sweep(address erc20, address to, uint256 amount) external {
        require(msg.sender == owner, "owner");
        (bool ok, bytes memory ret) = erc20.call(abi.encodeWithSignature("transfer(address,uint256)", to, amount));
        require(ok && (ret.length == 0 || abi.decode(ret, (bool))), "sweep");
    }

    function count() external view returns (uint256) {
        return tokens.length;
    }

    function tokenFor(string calldata underlying_) external view returns (address) {
        return tokenOf[keccak256(bytes(underlying_))];
    }

    /// Owner adds tokens that were deployed before the factory existed.
    function register(string calldata underlying_, address token) external {
        require(msg.sender == owner, "owner");
        require(_valid(bytes(underlying_)), "ticker");
        bytes32 key = keccak256(bytes(underlying_));
        require(tokenOf[key] == address(0), "exists");
        tokenOf[key] = token;
        tokens.push(token);
        emit Created(underlying_, token, msg.sender);
    }

    function create(string calldata underlying_) public returns (address token) {
        bytes memory raw = bytes(underlying_);
        require(_valid(raw), "ticker");
        bytes32 key = keccak256(raw);
        require(tokenOf[key] == address(0), "exists");
        token = address(
            new TestStock(string.concat("Test ", underlying_), string.concat("t", underlying_, "c"), underlying_, owner)
        );
        tokenOf[key] = token;
        tokens.push(token);
        emit Created(underlying_, token, msg.sender);
    }

    /// One transaction for any stock: creates its token if it doesn't exist yet, then gives the caller 5 test shares.
    /// Only works for tokens this factory created. Older registered tokens use their own faucet().
    function claim(string calldata underlying_) external returns (address token) {
        token = tokenOf[keccak256(bytes(underlying_))];
        if (token == address(0)) token = create(underlying_);
        TestStock(token).faucetFor(msg.sender);
    }

    /// Upper-case tickers as Yahoo writes them: A-Z, 0-9, and - . ^ =, at most 16 characters.
    function _valid(bytes memory raw) private pure returns (bool) {
        if (raw.length == 0 || raw.length > 16) return false;
        for (uint256 i = 0; i < raw.length; i++) {
            bytes1 c = raw[i];
            bool ok = (c >= 0x41 && c <= 0x5A) || (c >= 0x30 && c <= 0x39) || c == 0x2D || c == 0x2E || c == 0x5E || c == 0x3D;
            if (!ok) return false;
        }
        return true;
    }
}
