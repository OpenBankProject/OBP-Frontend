/*
 * Copyright (C) 2025-2026 TESOBE GmbH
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
import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { createLogger } from "@obp/shared/utils";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { obp_requests } from "$lib/obp/requests";
import {
  BadFilter,
  CONSENT_STATUSES,
  LIST_ROLE,
  PAGE_SIZE,
  consentExplorerEndpoints,
  consentFilters,
  consentsListPath,
  entitlementsOf,
  hasSystemRole,
  toConsentRow,
  type ConsentFilters,
  type ConsentRow,
  type OBPManagedConsent,
} from "$lib/server/consents";

const logger = createLogger("ConsentsPage");

/** Every participant's consents, filtered by Consumer and status from the URL. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const session = locals.session;
  if (!session?.data?.user) throw error(401, "Unauthorized");
  const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
  if (!token) throw error(401, "No API access token available");

  let filters: ConsentFilters;
  try {
    filters = consentFilters(url);
  } catch (e) {
    if (e instanceof BadFilter) throw error(400, e.message);
    throw e;
  }

  const endpoints = consentExplorerEndpoints(["list", "get", "revoke"]);
  const statuses = [...CONSENT_STATUSES];
  const hasRole = hasSystemRole(entitlementsOf(session.data.user), LIST_ROLE);
  // Don't call the API if the user can't read it: show the role alert instead.
  if (!hasRole) {
    return { hasRole, filters, statuses, consents: [] as ConsentRow[], pageSize: PAGE_SIZE, loadError: null, endpoints };
  }

  let consents: ConsentRow[] = [];
  let loadError: string | null = null;
  try {
    const response = await obp_requests.get(consentsListPath(filters), token);
    // Each consent is passed on by itself, without its position in the list.
    consents = ((response?.consents ?? []) as OBPManagedConsent[]).map((raw) => toConsentRow(raw));
    // Only the count is logged: a consent's ids never go into a log.
    logger.debug(`Retrieved ${consents.length} consent(s)`);
  } catch (e) {
    logger.error("Could not load the consents:", e instanceof Error ? e.message : String(e));
    loadError = e instanceof Error ? e.message : String(e);
  }

  return { hasRole, filters, statuses, consents, pageSize: PAGE_SIZE, loadError, endpoints };
};
