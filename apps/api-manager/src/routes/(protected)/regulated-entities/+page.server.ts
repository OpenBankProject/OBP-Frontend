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
import { error, fail, redirect } from "@sveltejs/kit";
import { createLogger } from "@obp/shared/utils";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { obp_requests } from "$lib/obp/requests";
import { statusOfFailure } from "$lib/server/consents";
import {
  ENTITY_FIELDS,
  REGULATED_ENTITY_ROLES,
  entitiesPath,
  entityBodyFromForm,
  failureMessage,
  regulatedEntityExplorerEndpoints,
  regulatedEntityPermissions,
  type RegulatedEntity,
} from "$lib/server/regulatedEntities";

const logger = createLogger("RegulatedEntitiesPage");

/** Every regulated entity in OBP-API, and the form for a new one. */
export const load: PageServerLoad = async ({ locals }) => {
  const session = locals.session;
  if (!session?.data?.user) throw error(401, "Unauthorized");
  const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
  if (!token) throw error(401, "No API access token available");

  let entities: RegulatedEntity[] = [];
  let loadError: string | null = null;
  try {
    entities = (await obp_requests.get(entitiesPath(), token))?.entities ?? [];
  } catch (e) {
    logger.error(`Could not list regulated entities (HTTP ${statusOfFailure(e)})`);
    loadError = failureMessage(e, "list the regulated entities");
  }

  return {
    entities,
    loadError,
    fields: ENTITY_FIELDS,
    createRole: REGULATED_ENTITY_ROLES.create,
    canCreate: regulatedEntityPermissions(session.data.user).canCreate,
    endpoints: regulatedEntityExplorerEndpoints(["list", "create"]),
  };
};

export const actions: Actions = {
  /** Creates an entity, for a user with the create role, and opens it. */
  create: async ({ locals, request }) => {
    const session = locals.session;
    const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
    if (!session?.data?.user || !token) return fail(401, { error: "You need to log in again to create an entity." });
    if (!regulatedEntityPermissions(session.data.user).canCreate) {
      return fail(403, { error: `You need the role ${REGULATED_ENTITY_ROLES.create} to create a regulated entity.` });
    }
    const parsed = entityBodyFromForm(await request.formData());
    if ("error" in parsed) return fail(400, { error: parsed.error });
    let created: RegulatedEntity;
    try {
      created = await obp_requests.post(entitiesPath(), parsed.body, token);
    } catch (e) {
      const status = statusOfFailure(e);
      logger.error(`Could not create a regulated entity (HTTP ${status})`);
      return fail(status, { error: failureMessage(e, "create the entity") });
    }
    redirect(303, `/regulated-entities/${encodeURIComponent(created.entity_id)}`);
  },
};
