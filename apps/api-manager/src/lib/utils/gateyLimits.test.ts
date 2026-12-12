import { describe, it, expect } from "vitest";
import { emptyGateyLimitForm, gateyLimitBody, gateyLimitToForm, describeLimitValue, NO_LIMIT, type GateyLimit } from "./gateyLimits";

const today = new Date("2026-12-12T10:00:00Z");

describe("gateyLimitBody", () => {
  it("sends empty values as no limit, and leaves out an empty bank, User and model group", () => {
    const body = gateyLimitBody({ ...emptyGateyLimitForm(today), per_day: "100000" });
    expect(body).toEqual({
      unit: "tokens", per_minute: NO_LIMIT, per_hour: NO_LIMIT, per_day: 100000, per_month: NO_LIMIT,
      max_concurrent_streams: NO_LIMIT, from_date: "2026-12-12T00:00:00Z", to_date: "2027-12-12T23:59:59Z",
    });
  });

  it("sends SYS, a User and a model group when given", () => {
    const body = gateyLimitBody({ ...emptyGateyLimitForm(today), bank_id: "SYS", user_id: " u1 ", model_group: "claude-haiku" });
    expect([body.bank_id, body.user_id, body.model_group]).toEqual(["SYS", "u1", "claude-haiku"]);
  });

  it("refuses a value that is not a whole number, and dates in the wrong order", () => {
    expect(() => gateyLimitBody({ ...emptyGateyLimitForm(today), per_hour: "-5" })).toThrow("Per hour");
    expect(() => gateyLimitBody({ ...emptyGateyLimitForm(today), per_hour: "1.5" })).toThrow("Per hour");
    expect(() => gateyLimitBody({ ...emptyGateyLimitForm(today), to_date: "2026-01-01" })).toThrow("to date");
  });

  it("allows 0, which allows nothing", () => {
    expect(gateyLimitBody({ ...emptyGateyLimitForm(today), per_minute: "0" }).per_minute).toBe(0);
  });
});

describe("gateyLimitToForm", () => {
  it("turns a limit back into the form, with no limit as empty", () => {
    const limit: GateyLimit = {
      gatey_limit_id: "l1", consumer_id: "c1", user_id: null, bank_id: "SYS", unit: "tokens", model_group: null,
      per_minute: NO_LIMIT, per_hour: 5000, per_day: NO_LIMIT, per_month: NO_LIMIT, max_concurrent_streams: 2,
      from_date: "2026-12-12T00:00:00Z", to_date: "2027-12-12T23:59:59Z", created_by_user_id: "u0",
    };
    const form = gateyLimitToForm(limit);
    expect([form.bank_id, form.per_minute, form.per_hour, form.max_concurrent_streams, form.to_date]).toEqual(["SYS", "", "5000", "2", "2027-12-12"]);
    expect(gateyLimitBody(form).per_hour).toBe(5000);
  });
});

describe("describeLimitValue", () => {
  it("says no limit for -1", () => {
    expect(describeLimitValue(NO_LIMIT)).toBe("No limit");
  });
});
