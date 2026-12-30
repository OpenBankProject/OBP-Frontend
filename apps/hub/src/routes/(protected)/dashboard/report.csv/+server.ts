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
import { error } from '@sveltejs/kit';
import { signInsBetween, usersBetween } from '$lib/server/dashboard';
import type { RequestHandler } from './$types';

/** A CSV value: quoted when it holds a comma, a quote or a line break. */
function cell(value: string | number): string {
	const text = String(value);
	return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * GET /dashboard/report.csv?month=YYYY-MM: one row for each day of the month with its sign-ins, the Users who signed in
 * and the Users created, then a row of totals. It needs the Roles CanGetUserSignInCounts and CanGetUserCounts.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const token = locals.session.data.oauth?.access_token ?? '';
	const month = url.searchParams.get('month') ?? '';
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) error(400, 'Give the month as YYYY-MM.');
	const [year, monthNumber] = month.split('-').map(Number);
	const from = `${month}-01`;
	const to = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
	let signIns, users;
	try {
		[signIns, users] = await Promise.all([signInsBetween(token, from, to), usersBetween(token, from, to)]);
	} catch (err) {
		error(403, err instanceof Error ? err.message : String(err));
	}
	const createdOn = new Map(users.days.map((day) => [day.date, day.users_created]));
	const rows = [
		['date', 'sign_ins', 'users_signed_in', 'users_created'],
		...signIns.days.map((day) => [day.date, day.sign_ins, day.users_signed_in, createdOn.get(day.date) ?? 0]),
		// The Users who signed in are counted once across the month, so the total is not the sum of the days
		['total', signIns.sign_ins, signIns.users_signed_in, users.users_created]
	];
	return new Response(rows.map((row) => row.map(cell).join(',')).join('\n') + '\n', {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="hub-report-${month}.csv"`
		}
	});
};
