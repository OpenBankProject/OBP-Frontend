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
import { obpRequests } from './obp';

/** The logged-in User with their Roles, read fresh from OBP-API, so a Role granted since login counts at once. */
export async function currentUser(token: string): Promise<{ user_id: string; entitlements?: { list: Array<{ entitlement_id?: string; role_name: string; bank_id?: string }> } }> {
	return obpRequests.get('/obp/v5.1.0/users/current', token);
}
