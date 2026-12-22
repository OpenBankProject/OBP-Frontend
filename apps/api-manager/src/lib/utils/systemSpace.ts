/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// SYS is the bank id OBP uses for the system space: what is not about any one bank.
// OBP checks a bank Role held at SYS only for some Roles: those of Dynamic Entities (definitions,
// records, row access) and of Domain APIs, the Group Roles for system level Groups, and CanUseGatey
// for Gatey requests that name no bank. So SYS is offered for those Roles alone. OBP would accept a grant of any other bank Role at SYS,
// but nothing would ever check it.
export const SYSTEM_SPACE = "SYS";

// The bank Roles OBP checks at SYS, other than those of Dynamic Entities and Domain APIs.
const OTHER_ROLES_CHECKED_AT_SYSTEM_SPACE = [
  "CanUseGatey",
  // A system level Group lives in SYS, so the Roles to manage it and its members are held there.
  "CanGetGroupsAtOneBank",
  "CanCreateGroupAtOneBank",
  "CanUpdateGroupAtOneBank",
  "CanDeleteGroupAtOneBank",
  "CanAddUserToGroupAtOneBank",
  "CanRemoveUserFromGroupAtOneBank",
  "CanGetUserGroupMembershipsAtOneBank",
];

// Whether a bank Role can usefully be held at SYS.
export function roleCanBeHeldAtSystemSpace(roleName: string): boolean {
  return /DynamicEntity|DomainApi/.test(roleName) || OTHER_ROLES_CHECKED_AT_SYSTEM_SPACE.includes(roleName);
}
