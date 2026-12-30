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
import { json } from '@sveltejs/kit';
import { obpRequests } from '$lib/server/obp';
import { DASHBOARD_ROLES } from '$lib/dashboardRoles';
import type { RequestHandler } from './$types';

/** The Roles the dashboard uses: only these may be asked for from here. */
const KNOWN = new Set<string>(DASHBOARD_ROLES);

/**
 * Ask for a Role, as the logged-in User, for the shared MissingRoleAlert widget: `{ role_name, bank_id }`. An
 * administrator accepts the request in the API Manager.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	const token = locals.session.data.oauth?.access_token;
	if (!token) return json({ message: 'Log in to ask for a Role.' }, { status: 401 });
	const body = await request.json().catch(() => null);
	const roleName = String(body?.role_name ?? '');
	if (!KNOWN.has(roleName)) return json({ message: `${roleName || 'That'} is not a Role this app uses.` }, { status: 400 });
	try {
		// Every Role the dashboard uses is a system Role, so it is asked for with no bank
		const created = await obpRequests.post('/obp/v5.1.0/entitlement-requests', { bank_id: '', role_name: roleName }, token);
		return json(created, { status: 201 });
	} catch (err) {
		return json({ message: err instanceof Error ? err.message : String(err) }, { status: 400 });
	}
};
