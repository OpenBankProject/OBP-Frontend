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
import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
vi.mock('./obp', () => ({
	obpRequests: {
		get: (...args: unknown[]) => get(...args),
		post: (...args: unknown[]) => post(...args),
		put: (...args: unknown[]) => put(...args)
	}
}));
vi.mock('./space', () => ({ centralSpace: () => 'central', runnerConsumerId: () => '' }));

import { STAFF_ROLES } from './staffAccess';
import { setUpStaffGroups, staffGroups, staffGroupsStatus } from './staffGroups';

const staffRoles = STAFF_ROLES.filter((r) => !r.system).map((r) => r.role_name);
const systemRoles = STAFF_ROLES.filter((r) => r.system).map((r) => r.role_name);

/** Answer each OBP-API path with its value. */
function answer(paths: Record<string, unknown>) {
	get.mockImplementation(async (path: string) => {
		const key = Object.keys(paths).find((p) => path.startsWith(p));
		if (key === undefined) throw new Error(`unexpected ${path}`);
		return paths[key];
	});
}

beforeEach(() => {
	get.mockReset();
	post.mockReset();
	put.mockReset();
});

describe('staffGroups', () => {
	it('puts the central space Roles in one Group and the system Roles in the other', () => {
		const [staff, administrators] = staffGroups();
		expect(staff).toMatchObject({ group_name: 'Conformator Staff', bank_id: 'central', roles: staffRoles });
		expect(administrators).toMatchObject({ group_name: 'Conformator Administrators', bank_id: 'SYS', held_at: '', roles: systemRoles });
		expect(staffRoles.length + systemRoles.length).toBe(STAFF_ROLES.length);
	});
});

describe('staffGroupsStatus', () => {
	it('says which Groups are set up, in step, held, waiting or rejected', async () => {
		answer({
			'/obp/v7.0.0/groups': {
				groups: [
					{ group_id: 'g-staff', bank_id: 'central', group_name: 'Conformator Staff', list_of_roles: [...staffRoles].reverse(), is_enabled: true },
					{ group_id: 'g-other', bank_id: 'elsewhere', group_name: 'Conformator Administrators', list_of_roles: systemRoles, is_enabled: true }
				]
			},
			'/obp/v7.0.0/my/group-membership-requests': {
				group_membership_requests: [
					{ group_membership_request_id: 'r2', group_id: 'g-staff', status: 'REJECTED', checker_comment: 'Staff only.', created: '2' },
					{ group_membership_request_id: 'r1', group_id: 'g-staff', status: 'INITIATED', checker_comment: '', created: '1' }
				]
			},
			'/obp/v5.1.0/users/current': { user_id: 'u', entitlements: { list: [] } }
		});
		const [staff, administrators] = await staffGroupsStatus('token');
		expect(staff).toMatchObject({ group_id: 'g-staff', set_up: true, in_step: true, held: false, waiting: false, rejected: 'Staff only.' });
		// A Group of the same name at another bank id is not Conformator's.
		expect(administrators).toMatchObject({ group_id: null, set_up: false, in_step: false });
	});

	it('counts a Group as held when the User holds every one of its Roles at its bank id', async () => {
		answer({
			'/obp/v7.0.0/groups': { groups: [] },
			'/obp/v7.0.0/my/group-membership-requests': { group_membership_requests: [] },
			'/obp/v5.1.0/users/current': { user_id: 'u', entitlements: { list: systemRoles.map((role_name) => ({ role_name, bank_id: '' })) } }
		});
		const [staff, administrators] = await staffGroupsStatus('token');
		expect(staff.held).toBe(false);
		expect(administrators.held).toBe(true);
	});
});

describe('setUpStaffGroups', () => {
	it('creates a missing Group, and updates and syncs one whose Roles are out of date', async () => {
		get.mockImplementation(async (path: string) =>
			path.includes('bank_id=central')
				? { groups: [{ group_id: 'g-staff', bank_id: 'central', group_name: 'Conformator Staff', list_of_roles: ['CanOldRole'], is_enabled: true }] }
				: { groups: [] }
		);
		const steps = await setUpStaffGroups('token');
		expect(steps.every((s) => s.ok)).toBe(true);
		expect(put).toHaveBeenCalledWith('/obp/v6.0.0/management/groups/g-staff', expect.objectContaining({ list_of_roles: staffRoles }), 'token');
		expect(post).toHaveBeenCalledWith('/obp/v7.0.0/management/groups/g-staff/sync-members', {}, 'token');
		expect(post).toHaveBeenCalledWith(
			'/obp/v6.0.0/management/groups',
			expect.objectContaining({ bank_id: 'SYS', group_name: 'Conformator Administrators', list_of_roles: systemRoles }),
			'token'
		);
	});

	it('leaves a Group that is already right alone, and reports a refusal', async () => {
		get.mockImplementation(async (path: string) => {
			if (path.includes('bank_id=central'))
				return { groups: [{ group_id: 'g-staff', bank_id: 'central', group_name: 'Conformator Staff', list_of_roles: staffRoles, is_enabled: true }] };
			throw new Error('OBP-20006: User is missing one or more roles: CanGetGroupsAtOneBank at SYS');
		});
		const steps = await setUpStaffGroups('token');
		expect(steps[0]).toMatchObject({ step: 'Conformator Staff is already up to date', ok: true });
		expect(steps[1]).toMatchObject({ ok: false });
		expect(steps[1].detail).toContain('CanGetGroupsAtOneBank at SYS');
		expect(put).not.toHaveBeenCalled();
		expect(post).not.toHaveBeenCalled();
	});
});
