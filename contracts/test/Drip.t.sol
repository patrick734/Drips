// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {DripFeeVault} from "../src/DripFeeVault.sol";
import {Drip} from "../src/Drip.sol";

contract Coin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Coin", "COIN") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// A coin with no creator() (still tradable; the whole fee goes to the vault).
contract PlainCoin is ERC20 {
    constructor() ERC20("Plain", "PLN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract DripTest is Test {
    uint160 constant SQRT_PRICE_1_1 = 79228162514264337593543950336;

    PoolManager manager;
    PoolModifyLiquidityTest lp;
    PoolSwapTest swapper;
    DripFeeVault vault;
    Drip drip;
    Coin coin;
    PoolKey key;
    address dev = makeAddr("dev");
    address user = makeAddr("user");
    address keeper = makeAddr("keeper");

    function setUp() public {
        manager = new PoolManager(address(this));
        lp = new PoolModifyLiquidityTest(manager);
        swapper = new PoolSwapTest(manager);
        vault = new DripFeeVault(address(this), makeAddr("treasury"));
        drip = new Drip(address(this), manager, payable(address(vault)), IHooks(address(0)), 3000, 60, 25, 5000);
        coin = new Coin(dev);
        key = _pool(address(coin));
        vm.deal(user, 100 ether);
    }

    receive() external payable {}

    function _pool(address c) internal returns (PoolKey memory k) {
        k = drip.keyFor(c);
        manager.initialize(k, SQRT_PRICE_1_1);
        Coin(c).mint(address(this), 1e30);
        ERC20(c).approve(address(lp), type(uint256).max);
        ERC20(c).approve(address(swapper), type(uint256).max);
        vm.deal(address(this), address(this).balance + 1e22);
        lp.modifyLiquidity{value: 1e21}(
            k,
            ModifyLiquidityParams({
                tickLower: -887_220, tickUpper: 887_220, liquidityDelta: SafeCast.toInt256(1e21), salt: 0
            }),
            ""
        );
    }

    function _move(bool up, uint256 amount) internal {
        swapper.swap{value: up ? amount : 0}(
            key,
            SwapParams({
                zeroForOne: up,
                amountSpecified: -int256(amount),
                sqrtPriceLimitX96: up ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        );
    }

    function _check(uint256 id) internal returns (bool ready, uint256 out) {
        (bool ok, bytes memory err) = address(drip).call(abi.encodeCall(drip.check, (id)));
        require(!ok, "check should revert");
        assembly {
            ready := mload(add(err, 36))
            out := mload(add(err, 68))
        }
    }

    function _get(uint256 id) internal view returns (Drip.Plan memory) {
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        return drip.getPlans(ids)[0];
    }

    function _start(uint256 deposit, uint256 perBuy, uint40 interval, uint256 bounty, uint256 minRate)
        internal
        returns (uint256)
    {
        vm.prank(user);
        return drip.start{value: deposit}(address(coin), perBuy, interval, bounty, minRate);
    }

    function test_buysOnSchedule_untilTheDepositRunsOut() public {
        // 3.3 HYPE: three buys of 1 HYPE with a 0.01 bounty each, and 0.27 left over.
        uint256 id = _start(3.3 ether, 1 ether, 1 days, 0.01 ether, 0);
        (bool ready, uint256 quoted) = _check(id);
        assertTrue(ready);
        vm.prank(keeper);
        uint256 got = drip.run(id);
        assertEq(got, quoted);
        assertEq(coin.balanceOf(user), got); // straight to the owner
        assertEq(keeper.balance, 0.01 ether);
        // Not again until a day later.
        (ready,) = _check(id);
        assertFalse(ready);
        vm.expectRevert(abi.encodeWithSelector(Drip.NotDue.selector, uint40(block.timestamp + 1 days)));
        drip.run(id);
        vm.warp(block.timestamp + 1 days);
        drip.run(id);
        vm.warp(block.timestamp + 1 days);
        drip.run(id);
        Drip.Plan memory p = _get(id);
        assertEq(p.buys, 3);
        assertEq(p.spent, 3 ether);
        assertEq(p.balance, 0.27 ether);
        assertEq(p.bought, coin.balanceOf(user));
        // Ran dry: the fourth buy waits for a top-up.
        vm.warp(block.timestamp + 1 days);
        (ready,) = _check(id);
        assertFalse(ready);
        vm.expectRevert(abi.encodeWithSelector(Drip.Underfunded.selector, 0.27 ether, 1.01 ether));
        drip.run(id);
        vm.prank(user);
        drip.topUp{value: 1 ether}(id);
        drip.run(id);
        assertEq(_get(id).buys, 4);
        // 0.25% of 4 HYPE = 0.01: half to the creator, half to the vault.
        assertEq(drip.owed(dev), 0.005 ether);
        assertEq(address(vault).balance, 0.005 ether);
        assertEq(address(drip).balance, 0.26 ether + 0.005 ether); // what's left in the plan + the creator's earnings
    }

    function test_priceCapMakesBuysWait() public {
        (, uint256 nowOut) = _quote(1 ether);
        // Cap: at least 95% of today's tokens per HYPE.
        uint256 minRate = (nowOut * 95) / 100;
        uint256 id = _start(5 ether, 1 ether, 1 hours, 0, minRate);
        // Someone pumps the coin past the cap: the buy waits.
        _move(true, 200 ether);
        (bool ready, uint256 out) = _check(id);
        assertFalse(ready);
        uint256 amountIn = 1 ether - 0.0025 ether;
        vm.expectRevert(abi.encodeWithSelector(Drip.TooExpensive.selector, out, (amountIn * minRate) / 1e18));
        drip.run(id);
        // The price comes back down: it runs.
        _move(false, 400 ether);
        (ready,) = _check(id);
        assertTrue(ready);
        uint256 got = drip.run(id);
        assertGe(got, (amountIn * minRate) / 1e18);
    }

    function _quote(uint256 amountIn) internal returns (bool, uint256 out) {
        (bool ok, bytes memory err) = address(drip).call(abi.encodeCall(drip.quoteFor, (address(coin), amountIn)));
        require(!ok);
        assembly {
            out := mload(add(err, 68))
        }
        return (true, out * 1e18 / amountIn);
    }

    function test_changeWithdrawStop() public {
        uint256 id = _start(10 ether, 1 ether, 7 days, 0.01 ether, 0);
        drip.run(id);
        uint40 next = _get(id).nextAt;
        // Only the owner manages the plan.
        vm.expectRevert(Drip.NotOwner.selector);
        drip.change(id, 2 ether, 1 days, 0, 0);
        vm.expectRevert(Drip.NotOwner.selector);
        drip.stop(id);
        // A shorter interval brings the next buy sooner (6 days sooner here).
        vm.prank(user);
        drip.change(id, 0.5 ether, 1 days, 0.002 ether, 0);
        Drip.Plan memory p = _get(id);
        assertEq(p.nextAt, next - 6 days);
        assertEq(p.perBuy, 0.5 ether);
        vm.warp(p.nextAt);
        drip.run(id);
        // Withdraw part, then stop for the rest.
        uint256 left = _get(id).balance;
        vm.prank(user);
        drip.withdraw(id, 1 ether);
        assertEq(_get(id).balance, left - 1 ether);
        vm.prank(user);
        vm.expectRevert(Drip.BadPlan.selector);
        drip.withdraw(id, 100 ether);
        uint256 before = user.balance;
        vm.prank(user);
        drip.stop(id);
        assertEq(user.balance - before, left - 1 ether);
        assertEq(uint8(_get(id).state), uint8(Drip.State.Stopped));
        vm.expectRevert(Drip.NotActive.selector);
        drip.run(id);
        vm.prank(user);
        vm.expectRevert(Drip.NotActive.selector);
        drip.topUp{value: 1 ether}(id);
        (bool ready,) = _check(id);
        assertFalse(ready);
    }

    function test_validation() public {
        vm.startPrank(user);
        vm.expectRevert(Drip.BadPlan.selector);
        drip.start{value: 1 ether}(address(coin), 0, 1 days, 0, 0);
        vm.expectRevert(Drip.BadPlan.selector);
        drip.start{value: 1 ether}(address(coin), 1 ether, 59, 0, 0);
        vm.expectRevert(Drip.BadPlan.selector);
        drip.start{value: 1 ether}(address(coin), 1 ether, 366 days, 0, 0);
        vm.expectRevert(Drip.BadPlan.selector);
        drip.start{value: 1 ether}(makeAddr("eoa"), 1 ether, 1 days, 0, 0);
        vm.expectRevert(abi.encodeWithSelector(Drip.Underfunded.selector, 1 ether, 1.01 ether));
        drip.start{value: 1 ether}(address(coin), 1 ether, 1 days, 0.01 ether, 0);
        vm.stopPrank();
        vm.expectRevert(Drip.TransferFailed.selector);
        payable(address(drip)).transfer(1);
        vm.expectRevert();
        drip.setSettings(101, 5000);
        vm.prank(user);
        vm.expectRevert();
        drip.setSettings(10, 5000);
    }

    function test_noCreator_allFeeToVault_andClaim() public {
        PlainCoin plain = new PlainCoin();
        _poolPlain(address(plain));
        vm.prank(user);
        uint256 id = drip.start{value: 2 ether}(address(plain), 2 ether, 1 days, 0, 0);
        drip.run(id);
        assertEq(address(vault).balance, 0.005 ether);
        // A creator coin: claim pays the creator whoever presses it.
        uint256 id2 = _start(1 ether, 1 ether, 1 days, 0, 0);
        drip.run(id2);
        vm.prank(keeper);
        drip.claim(dev);
        assertEq(dev.balance, 0.00125 ether);
        vm.expectRevert(Drip.NothingOwed.selector);
        drip.claim(dev);
        assertEq(drip.earned(dev), 0.00125 ether);
        // Views
        assertEq(drip.planCount(), 2);
        assertEq(drip.plansOf(user).length, 2);
        assertEq(drip.plansForCoin(address(plain))[0], id);
    }

    function _poolPlain(address c) internal {
        PoolKey memory k = drip.keyFor(c);
        manager.initialize(k, SQRT_PRICE_1_1);
        PlainCoin(c).mint(address(this), 1e30);
        ERC20(c).approve(address(lp), type(uint256).max);
        lp.modifyLiquidity{value: 1e21}(
            k,
            ModifyLiquidityParams({
                tickLower: -887_220, tickUpper: 887_220, liquidityDelta: SafeCast.toInt256(1e21), salt: 0
            }),
            ""
        );
    }

    /// HYPE always adds up: deposit = what's left + spent + bounties paid; spent = swapped + fee.
    function testFuzz_accounting(uint64 perRaw, uint32 bountyRaw, uint8 buysRaw) public {
        uint256 perBuy = bound(perRaw, 1e12, 5 ether);
        uint256 bounty = bound(bountyRaw, 0, 1e9) * 1e6;
        uint256 n = bound(buysRaw, 1, 6);
        uint256 deposit = (perBuy + bounty) * n + 123;
        vm.deal(user, deposit);
        uint256 id = _start(deposit, perBuy, 1 hours, bounty, 0);
        for (uint256 i; i < n; ++i) {
            vm.prank(keeper);
            drip.run(id);
            vm.warp(block.timestamp + 1 hours);
        }
        Drip.Plan memory p = _get(id);
        assertEq(p.buys, n);
        assertEq(p.balance, 123);
        assertEq(keeper.balance, bounty * n);
        uint256 fee = (perBuy * 25) / 10_000;
        assertEq(drip.owed(dev) + address(vault).balance, fee * n);
        assertEq(address(drip).balance, 123 + drip.owed(dev));
        assertEq(coin.balanceOf(user), p.bought);
    }
}
