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
import { createLogger } from "@obp/shared/utils";
import { obp_requests } from "$lib/obp/requests";
import { extractErrorDetails } from "$lib/obp/errors";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { error, fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const logger = createLogger("GroupMembershipRequestsPageServer");

export interface GroupMembershipRequest {
  group_membership_request_id: string;
  group_id: string;
  group_name: string;
  bank_id?: string | null;
  user_id: string;
  username: string;
  business_justification: string;
  status: "INITIATED" | "APPROVED" | "REJECTED";
  checker_user_id: string;
  checker_comment: string;
  created: string;
  updated: string;
}

/** The statuses the page can show: waiting for an answer, or answered. */
const SHOWN = { waiting: "INITIATED", approved: "APPROVED", rejected: "REJECTED" } as const;
type Shown = keyof typeof SHOWN;

function tokenOf(locals: App.Locals): string | undefined {
  return SessionOAuthHelper.getSessionOAuth(locals.session)?.accessToken;
}

/**
 * The requests to join the Groups this administrator may add users to. OBP-API returns only those: the requests for
 * Groups at each bank where they hold CanAddUserToGroupAtOneBank, and the system level Groups if they hold it at SYS.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
  if (!locals.session?.data?.user) throw error(401, "Unauthorized");
  const shown = (url.searchParams.get("status") ?? "waiting") as Shown;
  const status = SHOWN[shown] ?? SHOWN.waiting;
  const token = tokenOf(locals);
  if (!token) return { requests: [] as GroupMembershipRequest[], shown, error: "No API access token available" };
  try {
    const response = await obp_requests.get(`/obp/v7.0.0/management/group-membership-requests?status=${status}`, token);
    return { requests: response.group_membership_requests as GroupMembershipRequest[], shown, error: null };
  } catch (e) {
    logger.error("Error loading group membership requests:", e);
    return { requests: [] as GroupMembershipRequest[], shown, error: extractErrorDetails(e).message };
  }
};

/** Approve or reject one request, and say what happened. */
async function answer(locals: App.Locals, request: Request, decision: "approval" | "rejection") {
  const token = tokenOf(locals);
  if (!token) return fail(401, { error: "Unauthorized: No access token found in session." });
  const form = await request.formData();
  const requestId = String(form.get("group_membership_request_id") ?? "");
  const comment = String(form.get("comment") ?? "").trim();
  const who = String(form.get("username"));
  const group = String(form.get("group_name"));
  if (!requestId) return fail(400, { error: "Group membership request id is required." });
  if (decision === "rejection" && !comment) {
    return fail(400, { error: "Say why you reject the request: the user sees your comment.", requestId });
  }
  try {
    await obp_requests.post(
      `/obp/v7.0.0/management/group-membership-requests/${encodeURIComponent(requestId)}/${decision}`,
      comment ? { comment } : {},
      token,
    );
    return {
      success:
        decision === "approval"
          ? `${who} is now a member of ${group}, with its Roles.`
          : `The request from ${who} to join ${group} is rejected.`,
    };
  } catch (e) {
    logger.error(`Error sending the ${decision} of ${requestId}:`, e);
    return fail(400, { error: extractErrorDetails(e).message, requestId });
  }
}

export const actions: Actions = {
  approve: async ({ locals, request }) => answer(locals, request, "approval"),
  reject: async ({ locals, request }) => answer(locals, request, "rejection"),
};
