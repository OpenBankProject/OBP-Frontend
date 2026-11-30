import { describe, it, expect } from "vitest";
import { baseTypeName, isAbacRuleLanguage, schemaForLanguage, DEFAULT_ABAC_RULE_LANGUAGE } from "./abacRuleLanguage";

// A cut-down response of GET /obp/v6.0.0/management/abac-rules-schema, in the shape OBP-API sends
const schema = {
  parameters: [
    { name: "authenticatedUser", type: "User", description: "The logged-in user", required: true, category: "User" },
    { name: "accountOpt", type: "Option[BankAccount]", description: "Account context", required: false, category: "Account" },
  ],
  object_types: [
    { name: "User", description: "User object", properties: [{ name: "userId", type: "String", description: "Unique user ID" }] },
    { name: "BankAccount", description: "Bank account object", properties: [{ name: "balance", type: "BigDecimal", description: "Account balance" }] },
  ],
  examples: [{ rule_name: "Scala example", rule_code: "accountOpt.isDefined", description: "A Scala rule", policy: "account-access", is_active: true, rule_language: "scala" }],
  available_operators: ["==", "&&"],
  notes: ["A Scala note"],
  cel: {
    variables: [
      { name: "account", type: "Account", description: "The account of the request", required: false, category: "Account" },
      { name: "accountAttributes", type: "list(Attribute)", description: "Attributes of the account", required: false, category: "Account" },
    ],
    object_types: [
      { name: "Account", description: "A bank account", properties: [{ name: "balance", type: "double", description: "The account balance" }] },
      { name: "Attribute", description: "An attribute", properties: [{ name: "name", type: "string", description: "The attribute name" }] },
    ],
    examples: [{ rule_name: "CEL example", rule_code: "account != null && account.balance < 0", description: "A CEL rule", policy: "account-access", is_active: true, rule_language: "cel" }],
    notes: ["A CEL note"],
  },
};

describe("abacRuleLanguage", () => {
  it("makes CEL the default for new rules", () => {
    expect(DEFAULT_ABAC_RULE_LANGUAGE).toBe("cel");
  });

  it("accepts only the languages OBP-API accepts", () => {
    expect(isAbacRuleLanguage("cel")).toBe(true);
    expect(isAbacRuleLanguage("scala")).toBe(true);
    expect(isAbacRuleLanguage("javascript")).toBe(false);
    expect(isAbacRuleLanguage(undefined)).toBe(false);
  });

  it("finds the object type a variable refers to", () => {
    expect(baseTypeName("Option[BankAccount]")).toBe("BankAccount");
    expect(baseTypeName("List[Entitlement]")).toBe("Entitlement");
    expect(baseTypeName("list(Attribute)")).toBe("Attribute");
    expect(baseTypeName("User")).toBe("User");
  });

  it("reads the CEL section for CEL rules", () => {
    const cel = schemaForLanguage(schema, "cel")!;
    expect(cel.objects.filter((o) => o.isParameter).map((o) => o.name)).toEqual(["account", "accountAttributes"]);
    expect(cel.objects.find((o) => o.name === "accountAttributes")!.fields.map((f) => f.name)).toEqual(["name"]);
    expect(cel.examples).toEqual([{ title: "CEL example", code: "account != null && account.balance < 0", description: "A CEL rule", policy: "account-access" }]);
    expect(cel.notes).toEqual(["A CEL note"]);
    expect(cel.operators).toEqual([]);
  });

  it("reads the top level for Scala rules", () => {
    const scala = schemaForLanguage(schema, "scala")!;
    expect(scala.objects.filter((o) => o.isParameter).map((o) => o.name)).toEqual(["authenticatedUser", "accountOpt"]);
    expect(scala.examples[0].code).toBe("accountOpt.isDefined");
    expect(scala.operators).toEqual(["==", "&&"]);
  });

  it("gives null for CEL when OBP-API has no CEL section", () => {
    const { cel, ...withoutCel } = schema;
    expect(schemaForLanguage(withoutCel, "cel")).toBeNull();
    expect(schemaForLanguage(withoutCel, "scala")).not.toBeNull();
  });
});
