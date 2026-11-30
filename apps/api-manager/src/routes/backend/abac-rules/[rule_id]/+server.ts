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
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { obp_requests } from "$lib/obp/requests";
import { obpErrorResponse } from "$lib/obp/errors";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { createLogger } from '@obp/shared/utils';
import { isAbacRuleLanguage } from "$lib/utils/abacRuleLanguage";

const logger = createLogger("AbacRuleAPI");

export const PUT: RequestHandler = async ({ request, locals, params }) => {
  const session = locals.session;

  if (!session?.data?.user) {
    return json({ message: "Unauthorized", code: 401 }, { status: 401 });
  }

  const sessionOAuth = SessionOAuthHelper.getSessionOAuth(session);
  const accessToken = sessionOAuth?.accessToken;

  if (!accessToken) {
    logger.warn("No access token available for ABAC rule update");
    return json({ message: "No API access token available", code: 401 }, { status: 401 });
  }

  const ruleId = params.rule_id;

  if (!ruleId) {
    return json({ message: "Rule ID is required", code: 400 }, { status: 400 });
  }

  try {
    const body = await request.json();
    const { rule_name, rule_code, rule_language, description, is_active, policy } = body;

    // Validate required fields
    if (!rule_name || typeof rule_name !== "string") {
      return json(
        { message: "rule_name is required and must be a string", code: 400 }, { status: 400 },
      );
    }

    if (!rule_code || typeof rule_code !== "string") {
      return json(
        { message: "rule_code is required and must be a string", code: 400 }, { status: 400 },
      );
    }

    if (!policy || typeof policy !== "string") {
      return json(
        { message: "policy is required and must be a string", code: 400 }, { status: 400 },
      );
    }

    if (!isAbacRuleLanguage(rule_language)) {
      return json(
        { message: "rule_language is required and must be cel or scala", code: 400 }, { status: 400 },
      );
    }

    logger.info(`Updating ABAC rule: ${ruleId}`);
    logger.info(`Rule Name: ${rule_name}`);
    logger.info(`Rule Code: ${rule_code}`);

    // Build request body matching OBP API structure
    const requestBody: any = {
      rule_name,
      rule_code,
      rule_language,
      is_active: is_active !== undefined ? is_active : true,
    };

    if (description) {
      requestBody.description = description;
    }

    requestBody.policy = policy;

    const endpoint = `/obp/v6.0.0/management/abac-rules/${ruleId}`;
    logger.info(`PUT ${endpoint}`);
    logger.info(
      "Request body being sent to OBP:",
      JSON.stringify(requestBody, null, 2),
    );

    const response = await obp_requests.put(endpoint, requestBody, accessToken);

    logger.info("ABAC rule updated successfully");
    logger.info("OBP API response:", JSON.stringify(response, null, 2));
    return json(response);
  } catch (err) {
    logger.error(`Error updating ABAC rule ${ruleId}:`, err);

    const { body, status } = obpErrorResponse(err);
    return json(body, { status });
  }
};
