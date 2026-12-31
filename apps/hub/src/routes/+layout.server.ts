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
import { currentUser } from '$lib/server/currentUser';
import { apiManagerUrlIn, installedApps } from '$lib/server/apps';
import type { LayoutServerLoad } from './$types';

// Only what pages display goes to the browser; tokens stay in the server-side session.
export const load: LayoutServerLoad = async ({ locals }) => {
	const user = locals.session.data.user;
	const token = locals.session.data.oauth?.access_token;
	const [held, apps] = await Promise.all([
		user && token ? currentUser(token).then((current) => current?.entitlements?.list ?? []).catch(() => []) : Promise.resolve([]),
		installedApps()
	]);
	return {
		// The API Manager, from OBP-API's Apps page: a link in the menu, and where Role requests are accepted.
		apiManagerUrl: apiManagerUrlIn(apps),
		// The User's Roles, for the shared role widgets on each page. OBP-API still checks every Role itself.
		userEntitlements: held.map((g: { entitlement_id?: string; role_name: string; bank_id?: string }) => ({
			entitlement_id: String(g.entitlement_id ?? ''),
			role_name: g.role_name,
			bank_id: g.bank_id ?? ''
		})),
		user: user ? { username: user.username, email: user.email } : null
	};
};
