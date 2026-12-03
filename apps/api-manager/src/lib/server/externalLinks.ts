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
import { createLogger } from "@obp/shared/utils";
const logger = createLogger("LayoutServer");

// One menu link: the environment variable it comes from, and its value
export interface ExternalLink {
  variable: string;
  url: string | undefined;
}

// Variables already reported as missing, so each is logged once per process
const reportedMissing = new Set<string>();

export function validExternalLinks(
  links: Record<string, ExternalLink>,
): Record<string, string> {
  const valid: Record<string, string> = {};
  for (const [name, { variable, url }] of Object.entries(links)) {
    if (url) {
      valid[name] = url;
    } else if (!reportedMissing.has(variable)) {
      reportedMissing.add(variable);
      logger.warn(
        `Environment variable ${variable} is not set, it will not show up in the menu.`,
      );
    }
  }
  return valid;
}
