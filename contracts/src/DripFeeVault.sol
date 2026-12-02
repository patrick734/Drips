// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/**
 * @title DripFeeVault
 * @notice Collects Drip's share of the fee on each buy (in HYPE). Anyone can send what it holds to the treasury; the owner can only change
 *         which address the treasury is (later: the $DRIP buyback vault).
 */
contract DripFeeVault is Ownable2Step {
    address public treasury;

    event TreasurySet(address treasury);
    event Withdrawn(address treasury, uint256 amount);

    error InvalidConfig();
    error TransferFailed();

    constructor(address owner_, address treasury_) Ownable(owner_) {
        if (treasury_ == address(0)) revert InvalidConfig();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }

    receive() external payable {}

    function withdraw() external {
        uint256 amount = address(this).balance;
        (bool ok,) = treasury.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Withdrawn(treasury, amount);
    }

    function setTreasury(address t) external onlyOwner {
        if (t == address(0)) revert InvalidConfig();
        treasury = t;
        emit TreasurySet(t);
    }
}
