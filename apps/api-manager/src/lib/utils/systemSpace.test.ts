import { describe, it, expect } from "vitest";
import { roleCanBeHeldAtSystemSpace, SYSTEM_SPACE } from "./systemSpace";

describe("roleCanBeHeldAtSystemSpace", () => {
  it("offers SYS for the Roles of Dynamic Entities and Domain APIs", () => {
    expect(roleCanBeHeldAtSystemSpace("CanGetDynamicEntityRecord_obp_portal_page")).toBe(true);
    expect(roleCanBeHeldAtSystemSpace("CanCreateDomainApi")).toBe(true);
  });

  it("offers SYS for CanUseGatey, held there for Gatey requests that name no bank", () => {
    expect(roleCanBeHeldAtSystemSpace("CanUseGatey")).toBe(true);
  });

  it("does not offer SYS for other bank Roles, which nothing checks there", () => {
    expect(roleCanBeHeldAtSystemSpace("CanCreateAccount")).toBe(false);
    expect(roleCanBeHeldAtSystemSpace("CanUseGateyLater")).toBe(false);
  });

  it("is the bank id SYS", () => {
    expect(SYSTEM_SPACE).toBe("SYS");
  });
});
