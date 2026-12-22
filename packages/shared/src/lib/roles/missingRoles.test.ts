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
import { describe, expect, it } from 'vitest';
import { missingRolesOf } from './missingRoles';

describe('missingRolesOf', () => {
	it('reads a Role and its bank', () => {
		expect(missingRolesOf('OBP-20006: User is missing one or more roles: CanGetGroupsAtOneBank at conformator')).toEqual({
			roles: ['CanGetGroupsAtOneBank'],
			bankId: 'conformator'
		});
	});

	it('reads a bank written as Bank(...)', () => {
		expect(missingRolesOf('OBP-20006: User is missing one or more roles: CanGetDynamicEntityRecord_x at Bank(conformator)')).toEqual({
			roles: ['CanGetDynamicEntityRecord_x'],
			bankId: 'conformator'
		});
	});

	it('reads several system level Roles', () => {
		expect(missingRolesOf('OBP-20006: User is missing one or more roles: CanGetAnyUser, CanCreateBank')).toEqual({
			roles: ['CanGetAnyUser', 'CanCreateBank'],
			bankId: undefined
		});
	});

	it('reads Roles joined by "and", with no bank when the place is described in words', () => {
		expect(
			missingRolesOf("OBP-20006: User is missing one or more roles: CanAddUserToGroupAtOneBank and CanRemoveUserFromGroupAtOneBank at the Group's bank (SYS for a system level Group)")
		).toEqual({ roles: ['CanAddUserToGroupAtOneBank', 'CanRemoveUserFromGroupAtOneBank'], bankId: undefined });
	});

	it('ignores other errors', () => {
		expect(missingRolesOf('OBP-30001: Bank not found.')).toBeUndefined();
		expect(missingRolesOf(undefined)).toBeUndefined();
	});
});
