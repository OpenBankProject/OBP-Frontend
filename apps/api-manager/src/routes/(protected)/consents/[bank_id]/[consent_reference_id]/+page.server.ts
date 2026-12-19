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
import type { Actions, PageServerLoad } from "./$types";
import { error, fail } from "@sveltejs/kit";
import { createLogger } from "@obp/shared/utils";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { obp_requests } from "$lib/obp/requests";
import {
  REVOKE_ROLE,
  canRevokeAt,
  consentExplorerEndpoints,
  consentPath,
  entitlementsOf,
  statusOfFailure,
  toConsentDetail,
  type ConsentDetail,
} from "$lib/server/consents";

const logger = createLogger("ConsentPage");

/** One consent at a bank: its status, Consumer, user, dates and the accounts it opens. */
export const load: PageServerLoad = async ({ locals, params }) => {
  const session = locals.session;
  if (!session?.data?.user) throw error(401, "Unauthorized");
  const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
  if (!token) throw error(401, "No API access token available");

  let consent: ConsentDetail;
  try {
    consent = toConsentDetail(await obp_requests.get(consentPath(params.bank_id, params.consent_reference_id), token));
  } catch (e) {
    const status = statusOfFailure(e);
    logger.error(`Could not load a consent at ${params.bank_id} (HTTP ${status})`);
    // OBP-API's 404 and 403 pass through; anything else is OBP-API not answering properly.
    throw error(status, status === 502 ? "OBP-API could not return this consent. Please try again later." : (e as Error).message);
  }

  return {
    bankId: params.bank_id,
    consent,
    canRevoke: canRevokeAt(entitlementsOf(session.data.user), params.bank_id),
    revokeRole: REVOKE_ROLE,
    endpoints: consentExplorerEndpoints(["get", "revoke"]),
  };
};

export const actions: Actions = {
  /** Revokes the consent, for a user who holds the revoke role at its bank. */
  revoke: async ({ locals, params }) => {
    const session = locals.session;
    const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
    if (!session?.data?.user || !token) return fail(401, { error: "You need to log in again to revoke this consent." });
    if (!canRevokeAt(entitlementsOf(session.data.user), params.bank_id)) {
      return fail(403, { error: `You need the role ${REVOKE_ROLE} at ${params.bank_id} to revoke this consent.` });
    }
    try {
      await obp_requests.delete(consentPath(params.bank_id, params.consent_reference_id), token);
    } catch (e) {
      const status = statusOfFailure(e);
      logger.error(`Could not revoke a consent at ${params.bank_id} (HTTP ${status})`);
      return fail(status, { error: status === 502 ? "OBP-API could not revoke this consent. Please try again later." : (e as Error).message });
    }
    return { message: "The consent is revoked: its Consumer can no longer use it." };
  },
};
