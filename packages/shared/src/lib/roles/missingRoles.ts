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
/** The Roles an OBP-20006 error says the User lacks, and the bank it names, if any. */
export interface MissingRoles {
	roles: string[];
	/** The bank the Roles are needed at. Undefined for system level Roles. */
	bankId?: string;
}

/** Read the missing Roles out of an OBP-API error message, such as "OBP-20006: User is missing one or more roles: CanGetGroupsAtOneBank at conformator" or "... CanGetDynamicEntityRecord_x at Bank(conformator)". Returns undefined when the message is not about missing Roles. */
export function missingRolesOf(message: string | undefined | null): MissingRoles | undefined {
	const match = /missing one or more roles:\s*(.+)$/i.exec(message ?? '');
	if (!match) return undefined;
	const text = match[1].trim().replace(/\.$/, '');
	// The Roles come before " at ", and the bank after it, as "conformator" or "Bank(conformator)". Anything else after " at " names no bank.
	const at = /\s+at\s+/.exec(text);
	const rolesPart = at ? text.slice(0, at.index) : text;
	const bank = at ? /^(?:Bank\()?([A-Za-z0-9._-]+)\)?$/.exec(text.slice(at.index + at[0].length)) : null;
	const roles = rolesPart.match(/\bCan[A-Za-z0-9_]+/g) ?? [];
	return roles.length ? { roles, bankId: bank?.[1] } : undefined;
}
