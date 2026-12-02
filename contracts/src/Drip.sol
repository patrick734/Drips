// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Drip
 * @notice Recurring buys (dollar-cost averaging) of any coin launched on Montra. You deposit HYPE and set how much to
 *         spend per buy, how often, and optionally a price cap. Each time a buy is due, anyone may run it: the
 *         contract swaps `perBuy` HYPE for the coin through its Uniswap v4 pool, sends the tokens straight to your
 *         wallet, and pays the caller the bounty you set. Buys stop when the deposit runs out; you can top up,
 *         change the plan, or stop it and take back what's left at any time.
 *
 *         The price cap (`minRate`, the least tokens per 1 HYPE you accept, after the fee) is checked on the swap
 *         itself: if the coin is more expensive than that, the buy waits. 0 means no cap.
 *
 *         A fee (`feeBps`, at most `MAX_FEE_BPS`) is taken from each buy's HYPE; `creatorShareBps` of it is credited
 *         to the coin's creator (claimable), the rest goes to the fee vault. The owner of this contract can change the
 *         fee and the share within their bounds, nothing else.
 */
contract Drip is IUnlockCallback, Ownable2Step, ReentrancyGuard {
    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 100;
    uint40 public constant MIN_INTERVAL = 60;
    uint40 public constant MAX_INTERVAL = 365 days;

    enum State {
        None,
        Active,
        Stopped
    }

    struct Plan {
        address owner;
        State state;
        uint40 createdAt;
        /// @notice Seconds between buys.
        uint40 interval;
        /// @notice The next buy can run from this time.
        uint40 nextAt;
        uint32 buys;
        address coin;
        /// @notice HYPE spent per buy (the fee comes out of it).
        uint256 perBuy;
        /// @notice HYPE paid to whoever runs a buy.
        uint256 bounty;
        /// @notice Least tokens per 1e18 HYPE swapped (after the fee); 0 = any price.
        uint256 minRate;
        /// @notice HYPE left in the plan.
        uint256 balance;
        /// @notice HYPE spent on buys so far (including fees, excluding bounties).
        uint256 spent;
        /// @notice Tokens bought so far.
        uint256 bought;
    }

    IPoolManager public immutable poolManager;
    address payable public immutable feeVault;
    IHooks public immutable hooks;
    uint24 public immutable poolFee;
    int24 public immutable tickSpacing;

    uint16 public feeBps;
    uint16 public creatorShareBps;

    Plan[] private _plans;
    mapping(address => uint256[]) private _byOwner;
    mapping(address => uint256[]) private _byCoin;
    mapping(address => uint256) public owed;
    mapping(address => uint256) public earned;

    event PlanStarted(
        uint256 indexed id,
        address indexed owner,
        address indexed coin,
        uint256 perBuy,
        uint40 interval,
        uint256 bounty,
        uint256 minRate,
        uint256 deposit
    );
    event PlanChanged(uint256 indexed id, uint256 perBuy, uint40 interval, uint256 bounty, uint256 minRate);
    event ToppedUp(uint256 indexed id, uint256 amount);
    event Withdrawn(uint256 indexed id, uint256 amount);
    event PlanStopped(uint256 indexed id, uint256 refunded);
    event Bought(
        uint256 indexed id, address indexed runner, uint256 spent, uint256 tokens, uint256 fee, uint256 creatorCut
    );
    event Claimed(address indexed wallet, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error BadPlan();
    error NotActive();
    error NotOwner();
    error NotDue(uint40 nextAt);
    error Underfunded(uint256 balance, uint256 needed);
    error TooExpensive(uint256 out, uint256 minOut);
    error Overpaid(uint256 paid, uint256 budget);
    error PartialFill();
    error CheckResult(bool ready, uint256 out);
    error NotPoolManager();
    error NothingOwed();
    error TransferFailed();

    struct Job {
        address coin;
        uint256 amountIn;
        address recipient;
        bool quoting;
    }

    constructor(
        address owner_,
        IPoolManager poolManager_,
        address payable feeVault_,
        IHooks hooks_,
        uint24 poolFee_,
        int24 tickSpacing_,
        uint16 feeBps_,
        uint16 creatorShareBps_
    ) Ownable(owner_) {
        if (address(poolManager_) == address(0) || feeVault_ == address(0) || tickSpacing_ <= 0) {
            revert InvalidConfig();
        }
        poolManager = poolManager_;
        feeVault = feeVault_;
        hooks = hooks_;
        poolFee = poolFee_;
        tickSpacing = tickSpacing_;
        _set(feeBps_, creatorShareBps_);
    }

    receive() external payable {
        if (msg.sender != address(poolManager)) revert TransferFailed();
    }

    // ------------------------------------------------------------------ plans

    /**
     * @notice Starts a plan with the HYPE sent as its deposit. The first buy can run straight away. The deposit must
     *         cover at least one buy and its bounty.
     */
    function start(address coin, uint256 perBuy, uint40 interval, uint256 bounty, uint256 minRate)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        if (coin == address(0) || coin.code.length == 0) revert BadPlan();
        _validate(perBuy, interval);
        if (msg.value < perBuy + bounty) revert Underfunded(msg.value, perBuy + bounty);
        id = _plans.length;
        _plans.push(
            Plan({
                owner: msg.sender,
                state: State.Active,
                createdAt: uint40(block.timestamp),
                interval: interval,
                nextAt: uint40(block.timestamp),
                buys: 0,
                coin: coin,
                perBuy: perBuy,
                bounty: bounty,
                minRate: minRate,
                balance: msg.value,
                spent: 0,
                bought: 0
            })
        );
        _byOwner[msg.sender].push(id);
        _byCoin[coin].push(id);
        emit PlanStarted(id, msg.sender, coin, perBuy, interval, bounty, minRate, msg.value);
    }

    /// @notice Runs a plan's due buy. The tokens go to the plan's owner and the bounty to the caller.
    function run(uint256 id) external nonReentrant returns (uint256 tokens) {
        Plan storage p = _plans[id];
        if (p.state != State.Active) revert NotActive();
        if (block.timestamp < p.nextAt) revert NotDue(p.nextAt);
        uint256 need = p.perBuy + p.bounty;
        if (p.balance < need) revert Underfunded(p.balance, need);
        p.balance -= need;
        p.nextAt = uint40(block.timestamp) + p.interval;
        p.buys += 1;
        p.spent += p.perBuy;

        uint256 fee = (p.perBuy * feeBps) / BPS;
        uint256 amountIn = p.perBuy - fee;
        (uint256 paid, uint256 got) = _swap(Job({coin: p.coin, amountIn: amountIn, recipient: p.owner, quoting: false}));
        if (paid != amountIn) revert PartialFill();
        uint256 minOut = (amountIn * p.minRate) / 1e18;
        if (got < minOut) revert TooExpensive(got, minOut);
        p.bought += got;
        tokens = got;

        uint256 cut = _takeFee(p.coin, fee);
        if (p.bounty != 0) _sendHype(msg.sender, p.bounty);
        emit Bought(id, msg.sender, p.perBuy, got, fee, cut);
    }

    /// @notice Adds HYPE to your plan (restarts a plan that ran dry; it stays on its schedule).
    function topUp(uint256 id) external payable nonReentrant {
        Plan storage p = _owned(id);
        if (p.state != State.Active || msg.value == 0) revert NotActive();
        p.balance += msg.value;
        emit ToppedUp(id, msg.value);
    }

    /// @notice Changes your plan's amount, interval, bounty and price cap. The next buy keeps its time, unless the
    ///         new interval brings it sooner.
    function change(uint256 id, uint256 perBuy, uint40 interval, uint256 bounty, uint256 minRate) external {
        Plan storage p = _owned(id);
        if (p.state != State.Active) revert NotActive();
        _validate(perBuy, interval);
        if (interval < p.interval && p.buys != 0) {
            uint40 sooner = p.nextAt - p.interval + interval;
            if (sooner < p.nextAt) p.nextAt = sooner;
        }
        p.perBuy = perBuy;
        p.interval = interval;
        p.bounty = bounty;
        p.minRate = minRate;
        emit PlanChanged(id, perBuy, interval, bounty, minRate);
    }

    /// @notice Takes `amount` HYPE back out of your plan; it keeps running while the rest covers a buy.
    function withdraw(uint256 id, uint256 amount) external nonReentrant {
        Plan storage p = _owned(id);
        if (p.state != State.Active) revert NotActive();
        if (amount == 0 || amount > p.balance) revert BadPlan();
        p.balance -= amount;
        _sendHype(p.owner, amount);
        emit Withdrawn(id, amount);
    }

    /// @notice Stops your plan for good and returns everything left in it.
    function stop(uint256 id) external nonReentrant {
        Plan storage p = _owned(id);
        if (p.state != State.Active) revert NotActive();
        p.state = State.Stopped;
        uint256 left = p.balance;
        p.balance = 0;
        if (left != 0) _sendHype(p.owner, left);
        emit PlanStopped(id, left);
    }

    /**
     * @notice Whether `id` could run a buy right now, and how many tokens it would get. Always reverts with
     *         CheckResult(ready, out); call it with eth_call.
     */
    function check(uint256 id) external returns (bool) {
        Plan storage p = _plans[id];
        if (p.state != State.Active || block.timestamp < p.nextAt || p.balance < p.perBuy + p.bounty) {
            revert CheckResult(false, 0);
        }
        uint256 amountIn = p.perBuy - (p.perBuy * feeBps) / BPS;
        try this.quoteFor(p.coin, amountIn) {}
        catch (bytes memory err) {
            // CheckResult(bool, uint256): a 4-byte selector, then two 32-byte words.
            bytes4 sel;
            uint256 out;
            assembly {
                sel := mload(add(err, 32))
                out := mload(add(err, 68))
            }
            if (err.length == 68 && sel == CheckResult.selector) {
                revert CheckResult(out >= (amountIn * p.minRate) / 1e18, out);
            }
        }
        revert CheckResult(false, 0);
    }

    /// @notice Tokens the pool gives right now for `amountIn` HYPE. Always reverts with CheckResult(true, out).
    function quoteFor(address coin, uint256 amountIn) external returns (uint256) {
        _swap(Job({coin: coin, amountIn: amountIn, recipient: address(this), quoting: true}));
        return 0; // unreachable
    }

    /// @notice Sends a creator what they've earned from buys of their coin. Anyone may call it; it always pays that
    ///         wallet.
    function claim(address wallet) external nonReentrant returns (uint256 amount) {
        amount = owed[wallet];
        if (amount == 0) revert NothingOwed();
        owed[wallet] = 0;
        _sendHype(wallet, amount);
        emit Claimed(wallet, amount);
    }

    // ------------------------------------------------------------------ views

    function planCount() external view returns (uint256) {
        return _plans.length;
    }

    function getPlans(uint256[] calldata ids) external view returns (Plan[] memory out) {
        out = new Plan[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = _plans[ids[i]];
        }
    }

    function plansOf(address owner_) external view returns (uint256[] memory) {
        return _byOwner[owner_];
    }

    function plansForCoin(address coin) external view returns (uint256[] memory) {
        return _byCoin[coin];
    }

    function keyFor(address coin) public view returns (PoolKey memory) {
        return PoolKey({
            currency0: Currency.wrap(address(0)),
            currency1: Currency.wrap(coin),
            fee: poolFee,
            tickSpacing: tickSpacing,
            hooks: hooks
        });
    }

    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- internal

    function _owned(uint256 id) private view returns (Plan storage p) {
        p = _plans[id];
        if (msg.sender != p.owner) revert NotOwner();
    }

    function _validate(uint256 perBuy, uint40 interval) private pure {
        if (perBuy == 0 || interval < MIN_INTERVAL || interval > MAX_INTERVAL) revert BadPlan();
    }

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert InvalidConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _takeFee(address coin, uint256 fee) private returns (uint256 cut) {
        if (fee == 0) return 0;
        address creator = _creatorOf(coin);
        if (creator != address(0)) {
            cut = (fee * creatorShareBps) / BPS;
            owed[creator] += cut;
            earned[creator] += cut;
        }
        if (fee - cut != 0) _sendHype(feeVault, fee - cut);
    }

    function _swap(Job memory job) private returns (uint256 paid, uint256 out) {
        return abi.decode(poolManager.unlock(abi.encode(job)), (uint256, uint256));
    }

    /// @inheritdoc IUnlockCallback
    /// @dev Always a buy: HYPE (currency0) in, the coin out.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        Job memory j = abi.decode(data, (Job));
        PoolKey memory key = keyFor(j.coin);
        BalanceDelta delta = poolManager.swap(
            key,
            SwapParams({
                zeroForOne: true,
                amountSpecified: -SafeCast.toInt256(j.amountIn),
                sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1
            }),
            ""
        );
        int128 inDelta = delta.amount0();
        int128 outDelta = delta.amount1();
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 paid = inDelta < 0 ? uint256(uint128(-inDelta)) : 0;
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 out = outDelta > 0 ? uint256(uint128(outDelta)) : 0;
        if (paid > j.amountIn) revert Overpaid(paid, j.amountIn);
        if (j.quoting) revert CheckResult(true, out);
        if (paid != 0) poolManager.settle{value: paid}();
        if (out != 0) poolManager.take(key.currency1, j.recipient, out);
        return abi.encode(paid, out);
    }

    function _creatorOf(address coin) private view returns (address) {
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _sendHype(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
