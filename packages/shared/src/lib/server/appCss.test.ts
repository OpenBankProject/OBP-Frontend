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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// It lives under server/ only so that it runs in Node, where it can read the file.
const APP_CSS = fileURLToPath(new URL('../../app.css', import.meta.url));

describe('app.css', () => {
	it('puts every @import before any other rule', () => {
		const css = readFileSync(APP_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
		const statements = css
			.split(/[;{}]/)
			.map((s) => s.trim())
			.filter(Boolean);
		const lastImport = statements.map((s) => s.startsWith('@import')).lastIndexOf(true);
		const before = statements.slice(0, lastImport);
		expect(lastImport).toBeGreaterThan(-1);
		expect(before.filter((s) => !/^@(import|charset|layer)\b/.test(s))).toEqual([]);
	});
});
