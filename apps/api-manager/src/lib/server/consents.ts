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
import { explorerResourceDocUrl } from "$lib/server/glossaryCache";

// The Consents page: every participant's consents, for supervision.
// A consent is named by its consent reference id, in links and in the calls to OBP-API.
// The consent id and the JWT are credentials: OBP-API's v7.0.0 management endpoints never return them.

export const LIST_ROLE = "CanGetConsentsAtAnyBank";
export const REVOKE_ROLE = "CanRevokeConsentAtBank";
export const PAGE_SIZE = 50;

/** The statuses OBP-API gives consents, its own and the Berlin Group ones. */
export const CONSENT_STATUSES = [
  "INITIATED",
  "ACCEPTED",
  "REJECTED",
  "REVOKED",
  "EXPIRED",
  "received",
  "valid",
  "rejected",
  "revokedByPsu",
  "expired",
  "terminatedByTpp",
  "partiallyAuthorised",
] as const;

const CONSUMER_ID = /^[A-Za-z0-9._-]{1,100}$/;

export interface ConsentFilters {
  consumerId: string;
  status: string;
  offset: number;
}

/** One account a consent gives access to, through one view. */
export interface ConsentAccount {
  bank_id: string;
  account_id: string;
  view_id: string;
}

export interface ConsentRow {
  consent_reference_id: string;
  bank_id: string | null;
  consumer_id: string;
  created_by_user_id: string;
  status: string;
  last_action_date: string | null;
  last_usage_date: string | null;
  api_standard: string | null;
}

export interface ConsentDetail extends ConsentRow {
  valid_from: string | null;
  expires: string | null;
  accounts: ConsentAccount[];
  roles: { role_name: string; bank_id: string }[];
}

/** What OBP-API v7.0.0 returns for one consent; only these fields are read. */
export interface OBPManagedConsent {
  consent_reference_id: string;
  consumer_id: string;
  created_by_user_id: string;
  status: string;
  last_action_date?: string | null;
  last_usage_date?: string | null;
  api_standard?: string | null;
  valid_from?: string | null;
  expires?: string | null;
  views?: ConsentAccount[];
  entitlements?: { role_name: string; bank_id: string }[];
}

/** A problem with the query string, answered with 400 and a plain message. */
export class BadFilter extends Error {}

/** Reads the filters from the URL, so a link lands on the same list. */
export function consentFilters(url: URL): ConsentFilters {
  const consumerId = (url.searchParams.get("consumer_id") ?? "").trim();
  const status = url.searchParams.get("status") ?? "";
  const offsetText = url.searchParams.get("offset") ?? "0";
  if (consumerId && !CONSUMER_ID.test(consumerId)) {
    throw new BadFilter("The Consumer ID may only hold letters, digits, dots, hyphens and underscores.");
  }
  if (status && !(CONSENT_STATUSES as readonly string[]).includes(status)) {
    throw new BadFilter(`OBP-API has no consent status called ${status}.`);
  }
  if (!/^\d{1,6}$/.test(offsetText)) {
    throw new BadFilter("The offset must be a whole number of zero or more.");
  }
  return { consumerId, status, offset: Number(offsetText) };
}

/** The OBP-API path that lists consents with these filters. */
export function consentsListPath(filters: ConsentFilters): string {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(filters.offset) });
  if (filters.consumerId) query.set("consumer_id", filters.consumerId);
  if (filters.status) query.set("status", filters.status);
  return `/obp/v7.0.0/management/consents?${query}`;
}

/** The OBP-API path of one consent at a bank, which both reads it (GET) and revokes it (DELETE). */
export function consentPath(bankId: string, consentReferenceId: string): string {
  return `/obp/v7.0.0/management/banks/${encodeURIComponent(bankId)}/consents/${encodeURIComponent(consentReferenceId)}`;
}

/** The summary of a consent, as the list shows it. */
export function toConsentRow(raw: OBPManagedConsent): ConsentRow {
  const views = raw.views ?? [];
  return {
    consent_reference_id: raw.consent_reference_id,
    bank_id: views.length > 0 ? views[0].bank_id : null,
    consumer_id: raw.consumer_id,
    created_by_user_id: raw.created_by_user_id,
    status: raw.status,
    last_action_date: raw.last_action_date ?? null,
    last_usage_date: raw.last_usage_date ?? null,
    api_standard: raw.api_standard ?? null,
  };
}

/** The safe detail of a consent: its summary, its dates and what it gives access to. */
export function toConsentDetail(raw: OBPManagedConsent): ConsentDetail {
  return {
    ...toConsentRow(raw),
    valid_from: raw.valid_from ?? null,
    expires: raw.expires ?? null,
    accounts: (raw.views ?? []).map((v) => ({ bank_id: v.bank_id, account_id: v.account_id, view_id: v.view_id })),
    roles: (raw.entitlements ?? []).map((e) => ({ role_name: e.role_name, bank_id: e.bank_id })),
  };
}

interface Entitlement {
  role_name: string;
  bank_id?: string;
}

/** The signed-in user's entitlements, as the session keeps them. */
export function entitlementsOf(user: unknown): Entitlement[] {
  return ((user as { entitlements?: { list?: Entitlement[] } })?.entitlements?.list) ?? [];
}

/** True when the user holds a role at the system level. */
export function hasSystemRole(entitlements: Entitlement[], role: string): boolean {
  return entitlements.some((e) => e.role_name === role && !e.bank_id);
}

/** True when the user may revoke consents at this bank. */
export function canRevokeAt(entitlements: Entitlement[], bankId: string): boolean {
  return entitlements.some((e) => e.role_name === REVOKE_ROLE && e.bank_id === bankId);
}

/** The HTTP status for an OBP-API failure: its own 4xx, otherwise 502. */
export function statusOfFailure(e: unknown): number {
  const status = (e as { statusCode?: number })?.statusCode;
  return typeof status === "number" && status >= 400 && status < 500 ? status : 502;
}

/** The API Explorer links for the endpoints the Consents pages use. */
export function consentExplorerEndpoints(ops: ("list" | "get" | "revoke")[]) {
  const all = {
    list: { operation_id: "OBPv7.0.0-getConsents", verb: "GET", path: "/obp/v7.0.0/management/consents" },
    get: { operation_id: "OBPv7.0.0-getConsentAtBank", verb: "GET", path: "/obp/v7.0.0/management/banks/BANK_ID/consents/CONSENT_REFERENCE_ID" },
    revoke: { operation_id: "OBPv7.0.0-revokeConsentAtBank", verb: "DELETE", path: "/obp/v7.0.0/management/banks/BANK_ID/consents/CONSENT_REFERENCE_ID" },
  };
  return ops.map((op) => ({ ...all[op], url: explorerResourceDocUrl(all[op].operation_id) }));
}
