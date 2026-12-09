// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

interface IERC20V {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function transfer(address to, uint256 value) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

interface IStockFactory {
    function tokenFor(string calldata underlying) external view returns (address);
    function buy(string calldata underlying, address to, uint256 uiShares) external returns (address);
}

/// Club stock vault on Base Sepolia. TEST ONLY: test USDC and test stock tokens with no value.
///
/// - Members deposit USDC and get vault shares sized to what they put in.
/// - A member proposes "spend X USDC on N shares of TICKER". Votes are weighted by vault shares.
/// - It passes when more than half of the shares that existed at proposal time voted, and yes > no.
/// - On execute, the USDC goes to the test stock factory and the vault receives the stock.
/// - Any member can cash out: their slice of the vault's USDC and of every stock it holds.
/// - Voting locks the voter's shares until that vote closes, so the same money cannot vote twice.
///
/// New deposits are priced at the vault's cost basis (USDC + what its stock cost), since a
/// testnet contract has no trusted live price. The price per share in a buy is set by the
/// proposer and shown to voters, who approve it with their vote.
contract StockVault {
    IERC20V public immutable usdc;
    IStockFactory public immutable factory;
    uint256 public constant MAX_STOCKS = 8;
    uint64 public constant MIN_VOTE = 5 minutes;
    uint64 public constant MAX_VOTE = 30 days;

    struct Buy {
        address author;
        uint64 closesAt;
        bool executed;
        uint256 usdcAmount;
        uint256 uiShares;
        uint256 snapshotTotal;
        uint256 yes;
        uint256 no;
        string underlying;
    }

    mapping(bytes32 => uint256) public totalShares;
    mapping(bytes32 => mapping(address => uint256)) public sharesOf;
    mapping(bytes32 => uint256) public usdcOf;
    mapping(bytes32 => uint256) public costOf;
    mapping(bytes32 => address[]) internal stockList;
    mapping(bytes32 => mapping(address => uint256)) public stockOf;
    mapping(bytes32 => mapping(address => uint64)) public lockedUntil;
    mapping(bytes32 => uint256) public buyCount;
    mapping(bytes32 => mapping(uint256 => Buy)) internal buys;
    mapping(bytes32 => mapping(uint256 => mapping(address => bool))) public hasVoted;

    event Deposited(bytes32 indexed id, address indexed member, uint256 usdc, uint256 shares);
    event BuyProposed(bytes32 indexed id, uint256 indexed buyId, address author, string underlying, uint256 usdcAmount, uint256 uiShares, uint64 closesAt);
    event Voted(bytes32 indexed id, uint256 indexed buyId, address voter, bool yes, uint256 weight);
    event Bought(bytes32 indexed id, uint256 indexed buyId, address token, uint256 raw);
    event CashedOut(bytes32 indexed id, address indexed member, uint256 shares, uint256 usdc);

    constructor(address usdc_, address factory_) {
        usdc = IERC20V(usdc_);
        factory = IStockFactory(factory_);
    }

    function deposit(bytes32 id, uint256 amount) external returns (uint256 shares) {
        require(amount > 0, "amount");
        uint256 total = totalShares[id];
        uint256 nav = usdcOf[id] + costOf[id];
        shares = total == 0 || nav == 0 ? amount : amount * total / nav;
        require(shares > 0, "small");
        usdcOf[id] += amount;
        totalShares[id] = total + shares;
        sharesOf[id][msg.sender] += shares;
        require(usdc.transferFrom(msg.sender, address(this), amount), "usdc");
        emit Deposited(id, msg.sender, amount, shares);
    }

    function proposeBuy(bytes32 id, string calldata underlying, uint256 usdcAmount, uint256 uiShares, uint64 closesAt)
        external
        returns (uint256 buyId)
    {
        require(sharesOf[id][msg.sender] > 0, "member");
        require(usdcAmount > 0 && usdcAmount <= usdcOf[id], "amount");
        require(uiShares > 0, "shares");
        require(bytes(underlying).length > 0 && bytes(underlying).length <= 16, "ticker");
        require(closesAt >= block.timestamp + MIN_VOTE && closesAt <= block.timestamp + MAX_VOTE, "window");
        buyId = buyCount[id]++;
        Buy storage b = buys[id][buyId];
        b.author = msg.sender;
        b.closesAt = closesAt;
        b.usdcAmount = usdcAmount;
        b.uiShares = uiShares;
        b.snapshotTotal = totalShares[id];
        b.underlying = underlying;
        emit BuyProposed(id, buyId, msg.sender, underlying, usdcAmount, uiShares, closesAt);
    }

    function vote(bytes32 id, uint256 buyId, bool yes) external {
        Buy storage b = buys[id][buyId];
        require(b.author != address(0), "missing");
        require(block.timestamp < b.closesAt, "closed");
        uint256 weight = sharesOf[id][msg.sender];
        require(weight > 0, "member");
        require(!hasVoted[id][buyId][msg.sender], "voted");
        hasVoted[id][buyId][msg.sender] = true;
        if (yes) b.yes += weight;
        else b.no += weight;
        if (lockedUntil[id][msg.sender] < b.closesAt) lockedUntil[id][msg.sender] = b.closesAt;
        emit Voted(id, buyId, msg.sender, yes, weight);
    }

    function passed(bytes32 id, uint256 buyId) public view returns (bool) {
        Buy storage b = buys[id][buyId];
        return (b.yes + b.no) * 2 > b.snapshotTotal && b.yes > b.no;
    }

    function execute(bytes32 id, uint256 buyId) external {
        Buy storage b = buys[id][buyId];
        require(b.author != address(0), "missing");
        require(!b.executed, "done");
        require(block.timestamp >= b.closesAt, "open");
        require(passed(id, buyId), "lost");
        require(b.usdcAmount <= usdcOf[id], "amount");
        b.executed = true;
        usdcOf[id] -= b.usdcAmount;
        costOf[id] += b.usdcAmount;

        address known = factory.tokenFor(b.underlying);
        uint256 before = known == address(0) ? 0 : IERC20V(known).balanceOf(address(this));
        require(usdc.transfer(address(factory), b.usdcAmount), "usdc");
        address token = factory.buy(b.underlying, address(this), b.uiShares);
        uint256 got = IERC20V(token).balanceOf(address(this)) - before;
        if (stockOf[id][token] == 0) {
            bool listed;
            for (uint256 i = 0; i < stockList[id].length; i++) {
                if (stockList[id][i] == token) listed = true;
            }
            if (!listed) {
                require(stockList[id].length < MAX_STOCKS, "stocks");
                stockList[id].push(token);
            }
        }
        stockOf[id][token] += got;
        emit Bought(id, buyId, token, got);
    }

    /// Takes the caller's slice of the vault: USDC and every stock, then burns those shares.
    function cashOut(bytes32 id, uint256 shares) external {
        uint256 mine = sharesOf[id][msg.sender];
        require(shares > 0 && shares <= mine, "shares");
        require(block.timestamp >= lockedUntil[id][msg.sender], "locked");
        uint256 total = totalShares[id];
        uint256 usdcOut = usdcOf[id] * shares / total;
        costOf[id] -= costOf[id] * shares / total;
        usdcOf[id] -= usdcOut;
        sharesOf[id][msg.sender] = mine - shares;
        totalShares[id] = total - shares;
        address[] storage list = stockList[id];
        for (uint256 i = 0; i < list.length; i++) {
            uint256 held = stockOf[id][list[i]];
            uint256 out = held * shares / total;
            if (out > 0) {
                stockOf[id][list[i]] = held - out;
                require(IERC20V(list[i]).transfer(msg.sender, out), "stock");
            }
        }
        if (usdcOut > 0) require(usdc.transfer(msg.sender, usdcOut), "usdc");
        emit CashedOut(id, msg.sender, shares, usdcOut);
    }

    function stocks(bytes32 id) external view returns (address[] memory) {
        return stockList[id];
    }

    function getBuy(bytes32 id, uint256 buyId)
        external
        view
        returns (address author, uint64 closesAt, bool executed, uint256 usdcAmount, uint256 uiShares, uint256 snapshotTotal, uint256 yes, uint256 no, string memory underlying)
    {
        Buy storage b = buys[id][buyId];
        return (b.author, b.closesAt, b.executed, b.usdcAmount, b.uiShares, b.snapshotTotal, b.yes, b.no, b.underlying);
    }
}
