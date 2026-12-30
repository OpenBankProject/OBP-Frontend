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
/**
 * The system Roles the staff dashboard reads with. Each panel is shown to a User who holds its Role; OBP-API
 * checks every Role again on each call.
 */
export const ROLE_SIGN_IN_COUNTS = 'CanGetUserSignInCounts';
export const ROLE_USER_COUNTS = 'CanGetUserCounts';
export const ROLE_READ_METRICS = 'CanReadMetrics';
export const ROLE_AGGREGATE_METRICS = 'CanReadAggregateMetrics';
export const ROLE_GET_CONSUMERS = 'CanGetConsumers';
export const ROLE_CONSENT_COUNTS = 'CanGetConsentCounts';

export const DASHBOARD_ROLES = [
	ROLE_SIGN_IN_COUNTS,
	ROLE_USER_COUNTS,
	ROLE_READ_METRICS,
	ROLE_AGGREGATE_METRICS,
	ROLE_GET_CONSUMERS,
	ROLE_CONSENT_COUNTS
] as const;

/** Whether the User holds a system Role, from GET /users/current's entitlements. */
export function holds(entitlements: Array<{ role_name: string; bank_id?: string }>, roleName: string): boolean {
	return entitlements.some((entitlement) => entitlement.role_name === roleName && !entitlement.bank_id);
}
