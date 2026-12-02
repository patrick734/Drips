// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {DripFeeVault} from "../src/DripFeeVault.sol";
import {Drip} from "../src/Drip.sol";

/// A plan buying a live Montra coin on a fork of Elysium. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract DripFork -vv
contract DripForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function _check(Drip d, uint256 id) internal returns (bool ready, uint256 out) {
        (bool ok, bytes memory err) = address(d).call(abi.encodeCall(d.check, (id)));
        require(!ok, "check should revert");
        assembly {
            ready := mload(add(err, 36))
            out := mload(add(err, 68))
        }
    }

    function test_planOnARealPool() public {
        DripFeeVault vault = new DripFeeVault(address(this), address(this));
        Drip d = new Drip(
            address(this),
            IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1),
            payable(address(vault)),
            IHooks(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC),
            8388608,
            200,
            25,
            5000
        );
        address user = makeAddr("user");
        address keeper = makeAddr("keeper");
        vm.deal(user, 2 ether);
        vm.prank(user);
        uint256 id = d.start{value: 1.02 ether}(ROOM, 0.5 ether, 1 days, 0.01 ether, 0);
        (bool ready, uint256 quoted) = _check(d, id);
        assertTrue(ready);
        vm.prank(keeper);
        uint256 got = d.run(id);
        assertEq(got, quoted);
        assertEq(IERC20(ROOM).balanceOf(user), got);
        assertEq(keeper.balance, 0.01 ether);
        emit log_named_decimal_uint("ROOM from buy 1 (0.5 HYPE)", got, 18);
        vm.warp(block.timestamp + 1 days);
        vm.prank(keeper);
        uint256 got2 = d.run(id);
        emit log_named_decimal_uint("ROOM from buy 2 (0.5 HYPE)", got2, 18);
        assertLt(got2, got); // the first buy moved the price up
        Drip.Plan memory p;
        {
            uint256[] memory ids = new uint256[](1);
            ids[0] = id;
            p = d.getPlans(ids)[0];
        }
        assertEq(p.balance, 0);
        assertEq(p.bought, got + got2);
        // 0.25% of 1 HYPE, half to $ROOM's creator
        assertEq(d.owed(ROOM_CREATOR), 0.00125 ether);
        // A capped plan that asks for far more tokens than 1 HYPE buys waits.
        vm.prank(user);
        uint256 capped = d.start{value: 0.5 ether}(ROOM, 0.5 ether, 1 hours, 0, 1e40);
        (ready,) = _check(d, capped);
        assertFalse(ready);
        vm.expectRevert();
        d.run(capped);
        vm.prank(user);
        d.stop(capped);
        assertEq(address(d).balance, d.owed(ROOM_CREATOR));
    }
}
