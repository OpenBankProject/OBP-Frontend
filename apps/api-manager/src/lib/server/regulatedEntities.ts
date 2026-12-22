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
import { OBPRequestError } from "$lib/obp/errors";
import { explorerResourceDocUrl } from "$lib/server/glossaryCache";
import { entitlementsOf, hasSystemRole } from "$lib/server/consents";

// A regulator's register of licensed participants, kept in OBP-API v5.1.0.

export const REGULATED_ENTITY_ROLES = {
  create: "CanCreateRegulatedEntity",
  delete: "CanDeleteRegulatedEntity",
  getAttributes: "CanGetRegulatedEntityAttributes",
  createAttribute: "CanCreateRegulatedEntityAttribute",
  updateAttribute: "CanUpdateRegulatedEntityAttribute",
  deleteAttribute: "CanDeleteRegulatedEntityAttribute",
} as const;

export const ENTITY_STATUS = "ENTITY_STATUS";
export const ENTITY_STATUSES = ["applicant", "active", "suspended", "revoked"] as const;
/** The attributes OBP-API matches a client certificate on. */
export const CERTIFICATE_ATTRIBUTES = ["CERTIFICATE_SERIAL_NUMBER", "CERTIFICATE_CA_NAME"] as const;
/** The attributes the page shows apart from the others, in this order. */
export const KEY_ATTRIBUTES = [...CERTIFICATE_ATTRIBUTES, ENTITY_STATUS] as const;
export const ATTRIBUTE_TYPES = ["STRING", "INTEGER", "DOUBLE", "DATE_WITH_DAY"] as const;

/** The fields of a regulated entity, as OBP-API names them, with labels. */
export const ENTITY_FIELDS = [
  { name: "entity_name", label: "Name", required: true },
  { name: "entity_code", label: "Code", required: true },
  { name: "entity_type", label: "Type", required: false },
  { name: "certificate_authority_ca_owner_id", label: "Certificate authority owner ID", required: false },
  { name: "entity_certificate_public_key", label: "Certificate public key", required: false },
  { name: "entity_address", label: "Address", required: false },
  { name: "entity_town_city", label: "Town or city", required: false },
  { name: "entity_post_code", label: "Post code", required: false },
  { name: "entity_country", label: "Country", required: false },
  { name: "entity_web_site", label: "Web site", required: false },
] as const;

export type EntityFieldName = (typeof ENTITY_FIELDS)[number]["name"];

export type RegulatedEntity = { entity_id: string; services?: unknown } & Partial<Record<EntityFieldName, string>>;

export interface RegulatedEntityAttribute {
  regulated_entity_attribute_id: string;
  regulated_entity_id: string;
  name: string;
  attribute_type: string;
  value: string;
  is_active?: boolean;
}

const ENTITIES = "/obp/v5.1.0/regulated-entities";

/** The OBP-API path that lists regulated entities (GET) and creates one (POST). */
export const entitiesPath = () => ENTITIES;

/** The OBP-API path of one entity: GET reads it, DELETE deletes it. */
export const entityPath = (entityId: string) => `${ENTITIES}/${encodeURIComponent(entityId)}`;

/** The OBP-API path of an entity's attributes, or of one attribute. */
export function attributesPath(entityId: string, attributeId?: string): string {
  const base = `${entityPath(entityId)}/attributes`;
  return attributeId ? `${base}/${encodeURIComponent(attributeId)}` : base;
}

/** What the signed-in user may do here, from their system-level roles. */
export function regulatedEntityPermissions(user: unknown) {
  const ents = entitlementsOf(user);
  const has = (role: string) => hasSystemRole(ents, role);
  return {
    canCreate: has(REGULATED_ENTITY_ROLES.create),
    canDelete: has(REGULATED_ENTITY_ROLES.delete),
    canGetAttributes: has(REGULATED_ENTITY_ROLES.getAttributes),
    canCreateAttribute: has(REGULATED_ENTITY_ROLES.createAttribute),
    canUpdateAttribute: has(REGULATED_ENTITY_ROLES.updateAttribute),
    canDeleteAttribute: has(REGULATED_ENTITY_ROLES.deleteAttribute),
  };
}

/** OBP-API's own message for a failed call, or a plain one if it gave none. */
export function failureMessage(e: unknown, what: string): string {
  if (e instanceof OBPRequestError && e.message) return e.message;
  return `OBP-API could not ${what}. Please try again later.`;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** The body of POST /regulated-entities, or a message saying what is wrong. */
export function entityBodyFromForm(form: FormData): { body: Record<string, unknown> } | { error: string } {
  const body: Record<string, unknown> = {};
  for (const field of ENTITY_FIELDS) {
    const value = text(form, field.name);
    if (field.required && !value) return { error: `The entity needs a ${field.label.toLowerCase()}.` };
    body[field.name] = value;
  }
  // services is free JSON in OBP-API, so it must parse before it is sent.
  const services = text(form, "services");
  if (services) {
    try {
      body.services = JSON.parse(services);
    } catch {
      return { error: "The services must be valid JSON, for example [\"PSP_AI\", \"PSP_PI\"]." };
    }
  }
  return { body };
}

/** The body to create or change an attribute, or a message saying what is wrong. */
export function attributeBodyFromForm(form: FormData): { body: Record<string, unknown> } | { error: string } {
  const name = text(form, "name");
  const value = text(form, "value");
  const attributeType = text(form, "attribute_type");
  if (!name) return { error: "The attribute needs a name." };
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(name)) {
    return { error: "An attribute name may only hold letters, digits, dots, hyphens and underscores." };
  }
  if (!(ATTRIBUTE_TYPES as readonly string[]).includes(attributeType)) {
    return { error: `OBP-API has no attribute type called ${attributeType}.` };
  }
  // ENTITY_STATUS is read by OBP-API, so only its four statuses are accepted.
  if (name === ENTITY_STATUS && !(ENTITY_STATUSES as readonly string[]).includes(value)) {
    return { error: `ENTITY_STATUS must be one of ${ENTITY_STATUSES.join(", ")}.` };
  }
  return { body: { name, attribute_type: attributeType, value, is_active: form.get("is_active") !== "false" } };
}

/** The API Explorer links for the endpoints these pages use. */
export function regulatedEntityExplorerEndpoints(ops: ("list" | "get" | "create" | "delete" | "attributes")[]) {
  const all = {
    list: { operation_id: "OBPv5.1.0-getRegulatedEntities", verb: "GET", path: "/obp/v5.1.0/regulated-entities" },
    get: { operation_id: "OBPv5.1.0-getRegulatedEntityById", verb: "GET", path: "/obp/v5.1.0/regulated-entities/REGULATED_ENTITY_ID" },
    create: { operation_id: "OBPv5.1.0-createRegulatedEntity", verb: "POST", path: "/obp/v5.1.0/regulated-entities" },
    delete: { operation_id: "OBPv5.1.0-deleteRegulatedEntity", verb: "DELETE", path: "/obp/v5.1.0/regulated-entities/REGULATED_ENTITY_ID" },
    attributes: { operation_id: "OBPv5.1.0-getAllRegulatedEntityAttributes", verb: "GET", path: "/obp/v5.1.0/regulated-entities/REGULATED_ENTITY_ID/attributes" },
  };
  return ops.map((op) => ({ ...all[op], url: explorerResourceDocUrl(all[op].operation_id) }));
}
