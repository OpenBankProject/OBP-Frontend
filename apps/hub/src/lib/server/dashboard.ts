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
import {
	holds,
	ROLE_AGGREGATE_METRICS,
	ROLE_CONSENT_COUNTS,
	ROLE_GET_CONSUMERS,
	ROLE_READ_METRICS,
	ROLE_SIGN_IN_COUNTS,
	ROLE_USER_COUNTS
} from '$lib/dashboardRoles';

/**
 * A panel of the dashboard: what OBP-API answered, the reason it could not be read, or nothing when the User does
 * not hold the panel's Role (the page then offers to ask for it).
 */
export type Panel<T> = { data: T } | { problem: string } | null;

export interface SignIns {
	sign_ins: number;
	users_signed_in: number;
	days: Array<{ date: string; sign_ins: number; users_signed_in: number }>;
}
export interface Users {
	total_users: number;
	users_created: number;
	days: Array<{ date: string; users_created: number }>;
}
export interface Usage {
	calls: number;
	users: number;
	apps: number;
	consent_calls: number;
	average_ms: number;
}
/** Read apart from Usage: OBP-API puts every call in order of duration to find the percentile, which is slow. */
export interface ErrorsAndResponseTimes {
	errors: number;
	percentile_95_ms: number;
}
export interface Apps {
	total: number;
	enabled: number;
	created_in_period: number;
}
export interface Consents {
	created: number;
	revoked: number;
	expired: number;
}
export interface Ranked {
	name: string;
	count: number;
}

export interface Dashboard {
	/** The first and last day counted, as YYYY-MM-DD; days start at midnight UTC. */
	from: string;
	to: string;
	signIns: Panel<SignIns>;
	users: Panel<Users>;
	usage: Panel<Usage>;
	errorsAndResponseTimes: Panel<ErrorsAndResponseTimes>;
	apps: Panel<Apps>;
	consents: Panel<Consents>;
	busiestUsers: Panel<Ranked[]>;
	busiestApps: Panel<Ranked[]>;
	busiestApis: Panel<Ranked[]>;
}

/** How many days the dashboard counts, ending today. OBP-API's aggregate metrics cover at most 31 days. */
export const DASHBOARD_DAYS = 30;

const RANKED_ROWS = 10;

function isoDay(date: Date): string {
	return date.toISOString().slice(0, 10);
}

/** The period from the first day's midnight to the end of the last day, in OBP-API's metrics date format. */
function metricsRange(from: string, to: string): string {
	const end = new Date(`${to}T00:00:00.000Z`);
	end.setUTCDate(end.getUTCDate() + 1);
	return `from_date=${from}T00:00:00.000Z&to_date=${end.toISOString()}`;
}

async function panel<T>(held: boolean, read: () => Promise<T>): Promise<Panel<T>> {
	if (!held) return null;
	try {
		return { data: await read() };
	} catch (err) {
		return { problem: err instanceof Error ? err.message : String(err) };
	}
}

/** The last DASHBOARD_DAYS days, ending today. */
export function lastDays(today = new Date()): { from: string; to: string } {
	const first = new Date(today);
	first.setUTCDate(first.getUTCDate() - (DASHBOARD_DAYS - 1));
	return { from: isoDay(first), to: isoDay(today) };
}

/** The sign-ins of each day from `from` to `to` (both YYYY-MM-DD), as OBP-API counts them. */
export async function signInsBetween(token: string, from: string, to: string): Promise<SignIns> {
	const answer = await obpRequests.get(`/obp/v7.0.0/management/user-sign-in-counts?from_date=${from}&to_date=${to}`, token);
	return { sign_ins: answer.sign_ins, users_signed_in: answer.users_signed_in, days: answer.days };
}

/** The Users created on each day from `from` to `to`, and the number of Users now. */
export async function usersBetween(token: string, from: string, to: string): Promise<Users> {
	const answer = await obpRequests.get(`/obp/v7.0.0/management/user-counts?from_date=${from}&to_date=${to}`, token);
	return { total_users: answer.total_users, users_created: answer.users_created, days: answer.days };
}

/** The API calls from `from` to `to`, in total. */
export async function usageBetween(token: string, from: string, to: string): Promise<Usage> {
	const [totals] = await obpRequests.get(`/obp/v6.0.0/management/aggregate-metrics?${metricsRange(from, to)}`, token);
	return {
		calls: totals?.count ?? 0,
		users: totals?.distinct_user_count ?? 0,
		apps: totals?.distinct_consumer_count ?? 0,
		consent_calls: totals?.consent_call_count ?? 0,
		average_ms: Math.round(totals?.average_response_time ?? 0)
	};
}

/** The API calls from `from` to `to` answered with an error, and the time 95 in every 100 were answered within. */
export async function errorsAndResponseTimesBetween(token: string, from: string, to: string): Promise<ErrorsAndResponseTimes> {
	const answer = await obpRequests.get(`/obp/v6.0.0/management/aggregate-metrics/errors-and-response-times?${metricsRange(from, to)}`, token);
	return {
		errors: answer?.error_count ?? 0,
		percentile_95_ms: Math.round(answer?.percentile_95_response_time ?? 0)
	};
}

/**
 * The staff dashboard for the last DASHBOARD_DAYS days: each panel read only when the User holds its Role, all at
 * once. `entitlements` are the User's Roles from GET /users/current.
 */
export async function dashboard(token: string, entitlements: Array<{ role_name: string; bank_id?: string }>): Promise<Dashboard> {
	const { from, to } = lastDays();
	const range = metricsRange(from, to);
	const has = (role: string) => holds(entitlements, role);
	const [signIns, users, usage, errorsAndResponseTimes, apps, consents, busiestUsers, busiestApps, busiestApis] = await Promise.all([
		panel(has(ROLE_SIGN_IN_COUNTS), () => signInsBetween(token, from, to)),
		panel(has(ROLE_USER_COUNTS), () => usersBetween(token, from, to)),
		panel(has(ROLE_AGGREGATE_METRICS), () => usageBetween(token, from, to)),
		panel(has(ROLE_AGGREGATE_METRICS), () => errorsAndResponseTimesBetween(token, from, to)),
		panel(has(ROLE_GET_CONSUMERS), async () => {
			const answer = await obpRequests.get('/obp/v5.1.0/management/consumers', token);
			// Only these fields are read: a Consumer's key is never shown
			const consumers: Array<{ enabled: boolean; created: string }> = answer?.consumers ?? [];
			return {
				total: consumers.length,
				enabled: consumers.filter((consumer) => consumer.enabled).length,
				created_in_period: consumers.filter((consumer) => (consumer.created ?? '').slice(0, 10) >= from).length
			};
		}),
		panel(has(ROLE_CONSENT_COUNTS), async () => {
			const answer = await obpRequests.get(`/obp/v6.0.0/management/consents/counts?${range}`, token);
			const rows: Array<{ consents_created: number; consents_revoked: number; consents_expired: number }> = answer?.consent_counts ?? [];
			return {
				created: rows.reduce((sum, row) => sum + row.consents_created, 0),
				revoked: rows.reduce((sum, row) => sum + row.consents_revoked, 0),
				expired: rows.reduce((sum, row) => sum + row.consents_expired, 0)
			};
		}),
		panel(has(ROLE_READ_METRICS), async () => {
			const answer = await obpRequests.get(`/obp/v7.0.0/management/metrics/top-users?${range}&limit=${RANKED_ROWS}`, token);
			return (answer?.top_users ?? []).map((row: { user_name: string; user_id: string; count: number }) => ({
				name: row.user_name || row.user_id,
				count: row.count
			}));
		}),
		panel(has(ROLE_READ_METRICS), async () => {
			const answer = await obpRequests.get(`/obp/v5.1.0/management/metrics/top-consumers?${range}&limit=${RANKED_ROWS}`, token);
			return (answer?.top_consumers ?? []).map((row: { app_name: string; consumer_id: string; count: number }) => ({
				name: row.app_name || row.consumer_id,
				count: row.count
			}));
		}),
		panel(has(ROLE_READ_METRICS), async () => {
			const answer = await obpRequests.get(`/obp/v6.0.0/management/metrics/top-apis?${range}&limit=${RANKED_ROWS}`, token);
			return (answer?.top_apis ?? []).map((row: { operation_id: string; implemented_by_partial_function: string; count: number }) => ({
				name: row.operation_id || row.implemented_by_partial_function,
				count: row.count
			}));
		})
	]);
	return { from, to, signIns, users, usage, errorsAndResponseTimes, apps, consents, busiestUsers, busiestApps, busiestApis };
}
