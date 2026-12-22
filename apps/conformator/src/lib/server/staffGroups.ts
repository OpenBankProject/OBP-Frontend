/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
import { DYNAMIC_ENTITY_SYSTEM_SPACE_BANK_ID } from '@obp/shared/obp';
import { obpRequests } from './obp';
import { centralSpace } from './space';
import { messageOf } from './errors';
import { STAFF_ROLES, currentUser, holds } from './staffAccess';

/**
 * The OBP Groups that give the regulator's staff their Roles in one step. A Group belongs to one space, so the staff
 * Roles at the central space and the system Roles are two Groups. The second is in SYS, the system space: OBP-API
 * grants its system Roles at the empty bank id, where system Roles are read. An administrator is a member of both.
 */
export interface StaffGroup {
	group_name: string;
	description: string;
	/** The Group's space: the central space, or SYS. */
	bank_id: string;
	/** Where its Roles are held once granted: the central space, or the empty bank id for system Roles. */
	held_at: string;
	roles: string[];
}

export function staffGroups(): StaffGroup[] {
	return [
		{
			group_name: 'Conformator Staff',
			description: "The regulator's staff who run conformance testing in Conformator.",
			bank_id: centralSpace(),
			held_at: centralSpace(),
			roles: STAFF_ROLES.filter((r) => !r.system).map((r) => r.role_name)
		},
		{
			group_name: 'Conformator Administrators',
			description:
				"Conformator's system level Roles: creating participants' spaces, finding people by username, and checking and sealing the audit chains. Its members are also in Conformator Staff.",
			bank_id: DYNAMIC_ENTITY_SYSTEM_SPACE_BANK_ID,
			held_at: '',
			roles: STAFF_ROLES.filter((r) => r.system).map((r) => r.role_name)
		}
	];
}

interface ObpGroup {
	group_id: string;
	bank_id?: string | null;
	group_name: string;
	list_of_roles: string[];
	is_enabled: boolean;
}

interface MembershipRequest {
	group_membership_request_id: string;
	group_id: string;
	status: string;
	checker_comment: string;
	created: string;
}

/** The OBP Group that is this staff Group: the same name, at the same bank id. */
function matching(groups: ObpGroup[], wanted: StaffGroup): ObpGroup | undefined {
	return groups.find((g) => g.group_name === wanted.group_name && g.bank_id === wanted.bank_id);
}

/** Whether two lists hold the same Roles, in any order. */
function sameRoles(a: string[], b: string[]): boolean {
	const first = new Set(a);
	const second = new Set(b);
	return first.size === second.size && [...first].every((role) => second.has(role));
}

/**
 * Each staff Group as the logged-in User sees it: whether it is set up in OBP-API with Conformator's current Roles,
 * whether the User holds all its Roles, and their latest request to join it.
 */
export async function staffGroupsStatus(token: string) {
	const [groups, requests, user] = await Promise.all([
		obpRequests.get('/obp/v7.0.0/groups', token).then((r) => (r?.groups ?? []) as ObpGroup[]).catch(() => [] as ObpGroup[]),
		obpRequests
			.get('/obp/v7.0.0/my/group-membership-requests', token)
			.then((r) => (r?.group_membership_requests ?? []) as MembershipRequest[])
			.catch(() => [] as MembershipRequest[]),
		currentUser(token)
	]);
	const held = user?.entitlements?.list ?? [];
	return staffGroups().map((wanted) => {
		const found = matching(groups, wanted);
		// Newest first, so the first is the latest.
		const latest = found ? requests.find((r) => r.group_id === found.group_id) : undefined;
		return {
			...wanted,
			group_id: found?.group_id ?? null,
			set_up: Boolean(found),
			in_step: Boolean(found && sameRoles(found.list_of_roles, wanted.roles)),
			held: wanted.roles.every((role) => holds(held, role, wanted.held_at)),
			waiting: latest?.status === 'INITIATED',
			rejected: latest?.status === 'REJECTED' ? latest.checker_comment || 'No reason was given.' : null
		};
	});
}

/** Ask to join a staff Group, for an administrator to approve in the API Manager. */
export async function askToJoin(groupId: string, reason: string, token: string): Promise<void> {
	await obpRequests.post(
		'/obp/v7.0.0/my/group-membership-requests',
		{ group_id: groupId, ...(reason.trim() ? { business_justification: reason.trim() } : {}) },
		token
	);
}

/** The Roles an administrator needs to set up the staff Groups, at the central space and at SYS. */
export const GROUP_SETUP_ROLES = [
	'CanGetGroupsAtOneBank',
	'CanCreateGroupAtOneBank',
	'CanUpdateGroupAtOneBank',
	'CanAddUserToGroupAtOneBank',
	'CanRemoveUserFromGroupAtOneBank'
];

/** One step of setting up the staff Groups, and how it went. */
export interface GroupStep {
	step: string;
	ok: boolean;
	detail?: string;
}

/**
 * Create each staff Group that is missing, and bring the Roles of each existing one in line with Conformator's lists,
 * with the administrator's own token. When a Group's Roles change, its members get the new Roles and lose the ones
 * it no longer has. Safe to repeat: a Group that is already right is left alone.
 *
 * This needs CanGetGroupsAtOneBank, CanCreateGroupAtOneBank and CanUpdateGroupAtOneBank, and the Roles to add users
 * to and remove users from Groups, at the central space for one Group and at SYS for the other.
 */
export async function setUpStaffGroups(token: string): Promise<GroupStep[]> {
	const steps: GroupStep[] = [];
	for (const wanted of staffGroups()) {
		const where = wanted.bank_id === DYNAMIC_ENTITY_SYSTEM_SPACE_BANK_ID ? 'SYS, the system space' : `the central space ${wanted.bank_id}`;
		let existing: ObpGroup | undefined;
		try {
			const listed = await obpRequests.get(`/obp/v6.0.0/management/groups?bank_id=${encodeURIComponent(wanted.bank_id)}`, token);
			existing = matching((listed?.groups ?? []) as ObpGroup[], wanted);
		} catch (err) {
			steps.push({ step: `Find ${wanted.group_name} at ${where}`, ok: false, detail: messageOf(err) });
			continue;
		}
		if (!existing) {
			try {
				await obpRequests.post(
					'/obp/v6.0.0/management/groups',
					{ bank_id: wanted.bank_id, group_name: wanted.group_name, group_description: wanted.description, list_of_roles: wanted.roles, is_enabled: true },
					token
				);
				steps.push({ step: `Create ${wanted.group_name} at ${where}`, ok: true });
			} catch (err) {
				steps.push({ step: `Create ${wanted.group_name} at ${where}`, ok: false, detail: messageOf(err) });
			}
			continue;
		}
		if (sameRoles(existing.list_of_roles, wanted.roles) && existing.is_enabled) {
			steps.push({ step: `${wanted.group_name} is already up to date`, ok: true });
			continue;
		}
		try {
			await obpRequests.put(
				`/obp/v6.0.0/management/groups/${encodeURIComponent(existing.group_id)}`,
				{ group_description: wanted.description, list_of_roles: wanted.roles, is_enabled: true },
				token
			);
			await obpRequests.post(`/obp/v7.0.0/management/groups/${encodeURIComponent(existing.group_id)}/sync-members`, {}, token);
			steps.push({ step: `Update the Roles of ${wanted.group_name}, and of its members`, ok: true });
		} catch (err) {
			steps.push({ step: `Update the Roles of ${wanted.group_name}`, ok: false, detail: messageOf(err) });
		}
	}
	return steps;
}
