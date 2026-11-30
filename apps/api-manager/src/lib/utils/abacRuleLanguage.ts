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

// The languages an ABAC rule can be written in, and how the ABAC rule schema from OBP-API
// (GET /obp/v6.0.0/management/abac-rules-schema) describes each of them.
//
// CEL (Common Expression Language) is the default for new rules. CEL rules work on every OBP-API
// instance. Scala rules work only where OBP-API has allow_user_generated_scala_code=true.

export type AbacRuleLanguage = "cel" | "scala";

export const DEFAULT_ABAC_RULE_LANGUAGE: AbacRuleLanguage = "cel";

export const ABAC_RULE_LANGUAGES: Array<{ value: AbacRuleLanguage; label: string; hint: string }> = [
  {
    value: "cel",
    label: "CEL",
    hint: "Common Expression Language. Checked when saved, and allowed on every OBP-API instance.",
  },
  {
    value: "scala",
    label: "Scala",
    hint: "Allowed only where OBP-API has allow_user_generated_scala_code=true.",
  },
];

/** True for the two values OBP-API accepts as rule_language. */
export function isAbacRuleLanguage(value: unknown): value is AbacRuleLanguage {
  return value === "cel" || value === "scala";
}

export const ABAC_RULE_CODE_PLACEHOLDERS: Record<AbacRuleLanguage, string> = {
  cel: 'e.g. account != null && authenticatedUserEntitlements.exists(e, e.roleName == "CanReadAccountsAtOneBank")',
  scala: 'e.g. accountOpt.exists(_.accountType == "CURRENT")',
};

export interface AbacSchemaField {
  name: string;
  type: string;
  description: string;
}

/** A variable (parameter) a rule can use, or a type of object, with its fields. */
export interface AbacSchemaObject {
  name: string;
  description: string;
  fields: AbacSchemaField[];
  isParameter: boolean;
  category?: string;
}

export interface AbacSchemaExample {
  title: string;
  code: string;
  description: string;
  policy: string;
}

/** What the sidebar of the rule editor shows for one language. */
export interface AbacLanguageSchema {
  objects: AbacSchemaObject[];
  examples: AbacSchemaExample[];
  operators: string[];
  notes: string[];
}

// The section of the schema response that describes one language. Scala is at the top level;
// CEL is in the `cel` section, which has `variables` where Scala has `parameters`.
interface SchemaSection {
  variables: Array<{ name: string; type: string; description: string; category: string }>;
  object_types: Array<{ name: string; description: string; properties: AbacSchemaField[] }>;
  examples: Array<{ rule_name: string; rule_code: string; description: string; policy: string }>;
  available_operators: string[];
  notes: string[];
}

function sectionFor(schema: any, language: AbacRuleLanguage): SchemaSection | null {
  if (language === "cel") {
    const cel = schema?.cel;
    if (!cel) return null;
    return {
      variables: cel.variables,
      object_types: cel.object_types,
      examples: cel.examples,
      available_operators: [],
      notes: cel.notes,
    };
  }
  if (!schema?.object_types) return null;
  return {
    variables: schema.parameters,
    object_types: schema.object_types,
    examples: schema.examples,
    available_operators: schema.available_operators,
    notes: schema.notes,
  };
}

/** The object type a variable refers to: `Option[User]`, `List[Entitlement]` and `list(Attribute)` refer to User, Entitlement and Attribute. */
export function baseTypeName(typeName: string): string {
  const wrapped = typeName.match(/^(?:Option\[|List\[|list\()(.+)[\])]$/);
  return wrapped ? wrapped[1] : typeName;
}

/**
 * The variables, object types, examples, operators and notes for one language, from the ABAC rule
 * schema response. Returns null when the response has no section for that language (an OBP-API
 * older than CEL rules has no `cel` section).
 */
export function schemaForLanguage(schema: any, language: AbacRuleLanguage): AbacLanguageSchema | null {
  const section = sectionFor(schema, language);
  if (!section) return null;

  const objectTypes = new Map(section.object_types.map((objectType) => [objectType.name, objectType]));

  const variables: AbacSchemaObject[] = section.variables.flatMap((variable) => {
    const referencedType = objectTypes.get(baseTypeName(variable.type));
    if (!referencedType) return [];
    return [
      {
        name: variable.name,
        description: `${variable.description} - Type: ${variable.type}`,
        fields: referencedType.properties,
        isParameter: true,
        category: variable.category,
      },
    ];
  });

  const types: AbacSchemaObject[] = section.object_types.map((objectType) => ({
    name: objectType.name,
    description: objectType.description,
    fields: objectType.properties,
    isParameter: false,
  }));

  return {
    objects: [...variables, ...types],
    examples: section.examples.map((example) => ({
      title: example.rule_name,
      code: example.rule_code,
      description: example.description,
      policy: example.policy,
    })),
    operators: section.available_operators,
    notes: section.notes,
  };
}
