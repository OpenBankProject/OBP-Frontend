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
import type { Actions, PageServerLoad, RequestEvent } from "./$types";
import { error, fail, redirect } from "@sveltejs/kit";
import { createLogger } from "@obp/shared/utils";
import { SessionOAuthHelper } from "$lib/oauth/sessionHelper";
import { obp_requests } from "$lib/obp/requests";
import { statusOfFailure } from "$lib/server/consents";
import {
  ATTRIBUTE_TYPES,
  ENTITY_FIELDS,
  ENTITY_STATUS,
  ENTITY_STATUSES,
  KEY_ATTRIBUTES,
  REGULATED_ENTITY_ROLES,
  attributeBodyFromForm,
  attributesPath,
  entityPath,
  failureMessage,
  regulatedEntityExplorerEndpoints,
  regulatedEntityPermissions,
  type RegulatedEntity,
  type RegulatedEntityAttribute,
} from "$lib/server/regulatedEntities";

const logger = createLogger("RegulatedEntityPage");

/** One regulated entity, its attributes and what the user may change. */
export const load: PageServerLoad = async ({ locals, params }) => {
  const session = locals.session;
  if (!session?.data?.user) throw error(401, "Unauthorized");
  const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
  if (!token) throw error(401, "No API access token available");

  let entity: RegulatedEntity;
  try {
    entity = await obp_requests.get(entityPath(params.entity_id), token);
  } catch (e) {
    const status = statusOfFailure(e);
    logger.error(`Could not load a regulated entity (HTTP ${status})`);
    throw error(status, failureMessage(e, "return this entity"));
  }

  const permissions = regulatedEntityPermissions(session.data.user);
  let attributes: RegulatedEntityAttribute[] = [];
  let attributesError: string | null = null;
  // Without the role OBP-API would refuse, so the page shows the role alert.
  if (permissions.canGetAttributes) {
    try {
      attributes = (await obp_requests.get(attributesPath(params.entity_id), token))?.attributes ?? [];
    } catch (e) {
      logger.error(`Could not list an entity's attributes (HTTP ${statusOfFailure(e)})`);
      attributesError = failureMessage(e, "list this entity's attributes");
    }
  }

  return {
    entity,
    attributes,
    attributesError,
    permissions,
    roles: REGULATED_ENTITY_ROLES,
    fields: ENTITY_FIELDS,
    keyAttributes: [...KEY_ATTRIBUTES] as string[],
    statusName: ENTITY_STATUS,
    statuses: [...ENTITY_STATUSES] as string[],
    attributeTypes: [...ATTRIBUTE_TYPES],
    endpoints: regulatedEntityExplorerEndpoints(["get", "delete", "attributes"]),
  };
};

type Permission = keyof ReturnType<typeof regulatedEntityPermissions>;

/** The token for an action, or a failure: 401 when logged out, 403 without the role. */
function authorise(event: RequestEvent, permission: Permission, role: string, what: string) {
  const session = event.locals.session;
  const token = SessionOAuthHelper.getSessionOAuth(session)?.accessToken;
  if (!session?.data?.user || !token) return { failure: fail(401, { error: `You need to log in again to ${what}.` }) };
  if (!regulatedEntityPermissions(session.data.user)[permission]) {
    return { failure: fail(403, { error: `You need the role ${role} to ${what}.` }) };
  }
  return { token };
}

/** A failed call to OBP-API, as the form shows it. */
function failed(e: unknown, what: string) {
  const status = statusOfFailure(e);
  logger.error(`Could not ${what} (HTTP ${status})`);
  return fail(status, { error: failureMessage(e, what) });
}

export const actions: Actions = {
  /** Deletes the entity and goes back to the register. */
  remove: async (event) => {
    const auth = authorise(event, "canDelete", REGULATED_ENTITY_ROLES.delete, "delete this entity");
    if ("failure" in auth) return auth.failure;
    try {
      await obp_requests.delete(entityPath(event.params.entity_id), auth.token);
    } catch (e) {
      return failed(e, "delete this entity");
    }
    redirect(303, "/regulated-entities");
  },

  /** Adds an attribute, such as a certificate's serial number or the status. */
  addAttribute: async (event) => {
    const auth = authorise(event, "canCreateAttribute", REGULATED_ENTITY_ROLES.createAttribute, "add an attribute");
    if ("failure" in auth) return auth.failure;
    const parsed = attributeBodyFromForm(await event.request.formData());
    if ("error" in parsed) return fail(400, { error: parsed.error });
    try {
      await obp_requests.post(attributesPath(event.params.entity_id), parsed.body, auth.token);
    } catch (e) {
      return failed(e, "add the attribute");
    }
    return { message: `The attribute ${parsed.body.name} is added.` };
  },

  /** Changes an attribute's name, type, value or whether it is active. */
  updateAttribute: async (event) => {
    const auth = authorise(event, "canUpdateAttribute", REGULATED_ENTITY_ROLES.updateAttribute, "change an attribute");
    if ("failure" in auth) return auth.failure;
    const form = await event.request.formData();
    const attributeId = String(form.get("attribute_id") ?? "");
    if (!attributeId) return fail(400, { error: "The form did not say which attribute to change." });
    const parsed = attributeBodyFromForm(form);
    if ("error" in parsed) return fail(400, { error: parsed.error });
    try {
      await obp_requests.put(attributesPath(event.params.entity_id, attributeId), parsed.body, auth.token);
    } catch (e) {
      return failed(e, "change the attribute");
    }
    return { message: `The attribute ${parsed.body.name} is saved.` };
  },

  /** Deletes one attribute. */
  deleteAttribute: async (event) => {
    const auth = authorise(event, "canDeleteAttribute", REGULATED_ENTITY_ROLES.deleteAttribute, "delete an attribute");
    if ("failure" in auth) return auth.failure;
    const attributeId = String((await event.request.formData()).get("attribute_id") ?? "");
    if (!attributeId) return fail(400, { error: "The form did not say which attribute to delete." });
    try {
      await obp_requests.delete(attributesPath(event.params.entity_id, attributeId), auth.token);
    } catch (e) {
      return failed(e, "delete the attribute");
    }
    return { message: "The attribute is deleted." };
  },
};
