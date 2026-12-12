/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Gatey limits: how much a Consumer may use Gatey, the OBP AI Gateway. OBP-API holds them
// (GET, POST, PUT and DELETE /obp/v7.0.0/management/consumers/CONSUMER_ID/gatey-limits) and Gatey enforces them.

export const GATEY_LIMITS_API_VERSION = "v7.0.0";

// The Roles OBP-API asks for on each call: Gatey limits share the Roles of rate limits.
export const GATEY_LIMIT_ROLES = {
  get: "CanReadCallLimits",
  create: "CanCreateRateLimits",
  update: "CanUpdateRateLimits",
  delete: "CanDeleteRateLimits",
} as const;

// What a limit counts: tokens (input, cache and output together), or cost in minor units of the bank's currency.
export const GATEY_LIMIT_UNITS = ["tokens", "cost"] as const;
export type GateyLimitUnit = (typeof GATEY_LIMIT_UNITS)[number];

// -1 means no limit for a period, or for streams.
export const NO_LIMIT = -1;

// A Gatey limit as OBP-API returns it.
export interface GateyLimit {
  gatey_limit_id: string;
  consumer_id: string;
  user_id: string | null;
  bank_id: string | null;
  unit: string;
  model_group: string | null;
  per_minute: number;
  per_hour: number;
  per_day: number;
  per_month: number;
  max_concurrent_streams: number;
  from_date: string;
  to_date: string;
  created_by_user_id: string;
}

// The form's values: text as typed, where an empty value means "none" (no limit, or every bank, User or model).
export interface GateyLimitForm {
  unit: GateyLimitUnit;
  bank_id: string;
  user_id: string;
  model_group: string;
  per_minute: string;
  per_hour: string;
  per_day: string;
  per_month: string;
  max_concurrent_streams: string;
  from_date: string; // YYYY-MM-DD
  to_date: string; // YYYY-MM-DD
}

// The body of POST and PUT, in the shape OBP-API asks for.
export interface GateyLimitBody {
  user_id?: string;
  bank_id?: string;
  unit: GateyLimitUnit;
  model_group?: string;
  per_minute: number;
  per_hour: number;
  per_day: number;
  per_month: number;
  max_concurrent_streams: number;
  from_date: string;
  to_date: string;
}

// A date as YYYY-MM-DD, in UTC.
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// An empty form for a new limit: tokens, no limit in any period, from today for a year.
export function emptyGateyLimitForm(today: Date = new Date()): GateyLimitForm {
  const inAYear = new Date(today);
  inAYear.setUTCFullYear(inAYear.getUTCFullYear() + 1);
  return {
    unit: "tokens",
    bank_id: "",
    user_id: "",
    model_group: "",
    per_minute: "",
    per_hour: "",
    per_day: "",
    per_month: "",
    max_concurrent_streams: "",
    from_date: dayOf(today),
    to_date: dayOf(inAYear),
  };
}

// The form for an existing limit, so it can be edited.
export function gateyLimitToForm(limit: GateyLimit): GateyLimitForm {
  const asText = (value: number) => (value === NO_LIMIT ? "" : String(value));
  return {
    unit: limit.unit === "cost" ? "cost" : "tokens",
    bank_id: limit.bank_id ?? "",
    user_id: limit.user_id ?? "",
    model_group: limit.model_group ?? "",
    per_minute: asText(limit.per_minute),
    per_hour: asText(limit.per_hour),
    per_day: asText(limit.per_day),
    per_month: asText(limit.per_month),
    max_concurrent_streams: asText(limit.max_concurrent_streams),
    from_date: limit.from_date.slice(0, 10),
    to_date: limit.to_date.slice(0, 10),
  };
}

// A limit value: empty is no limit (-1); otherwise a whole number of 0 or more.
function limitValue(label: string, text: string): number {
  const trimmed = text.trim();
  if (trimmed === "") return NO_LIMIT;
  if (!/^\d+$/.test(trimmed)) throw new Error(`${label} must be a whole number of 0 or more, or empty for no limit.`);
  return Number(trimmed);
}

// The body to send for a form, or an error saying what is wrong.
export function gateyLimitBody(form: GateyLimitForm): GateyLimitBody {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.from_date) || !/^\d{4}-\d{2}-\d{2}$/.test(form.to_date)) {
    throw new Error("Give a from date and a to date.");
  }
  if (form.to_date < form.from_date) throw new Error("The to date must not be before the from date.");
  const body: GateyLimitBody = {
    unit: form.unit,
    per_minute: limitValue("Per minute", form.per_minute),
    per_hour: limitValue("Per hour", form.per_hour),
    per_day: limitValue("Per day", form.per_day),
    per_month: limitValue("Per month", form.per_month),
    max_concurrent_streams: limitValue("Streams at the same time", form.max_concurrent_streams),
    from_date: `${form.from_date}T00:00:00Z`,
    to_date: `${form.to_date}T23:59:59Z`,
  };
  if (form.bank_id.trim()) body.bank_id = form.bank_id.trim();
  if (form.user_id.trim()) body.user_id = form.user_id.trim();
  if (form.model_group.trim()) body.model_group = form.model_group.trim();
  return body;
}

// A limit value for display.
export function describeLimitValue(value: number): string {
  return value === NO_LIMIT ? "No limit" : value.toLocaleString();
}
