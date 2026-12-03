/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The folders the tests work with
export const e2eDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const appDir = resolve(e2eDir, '..');
export const runnerDir = resolve(appDir, '..', 'conformator-runner');

// The test users' logins live in .env.e2e next to package.json. Git ignores it. Values already set in the
// environment win, so a CI job can pass them in instead.
const envFile = resolve(appDir, '.env.e2e');
const fromFile: Record<string, string> = {};
if (existsSync(envFile)) {
	for (const line of readFileSync(envFile, 'utf8').split('\n')) {
		const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
		if (match) fromFile[match[1]] = match[2].replace(/^"(.*)"$/, '$1');
	}
}
const value = (name: string, fallback?: string): string => process.env[name] ?? fromFile[name] ?? fallback ?? '';

export type Who = 'staff' | 'approver' | 'participant';

export interface TestUser {
	username: string;
	password: string;
}

function user(who: Who): TestUser {
	const key = who.toUpperCase();
	return { username: value(`E2E_${key}_USERNAME`), password: value(`E2E_${key}_PASSWORD`) };
}

export const env = {
	baseUrl: value('E2E_BASE_URL', 'http://localhost:5185'),
	// The authentication provider to choose on OBP-OIDC's sign-in page. Empty: keep the one the page offers first.
	oidcProvider: value('E2E_OIDC_PROVIDER'),
	users: { staff: user('staff'), approver: user('approver'), participant: user('participant') } as Record<Who, TestUser>,
	// The ports of the two fake banks the journey starts: one that behaves, and one that gives balances with two decimals
	goodBankPort: Number(value('E2E_GOOD_BANK_PORT', '8443')),
	brokenBankPort: Number(value('E2E_BROKEN_BANK_PORT', '8444'))
};

export function requireUser(who: Who): TestUser {
	const u = env.users[who];
	if (!u.username || !u.password) {
		throw new Error(`No login for the ${who} test user. Put E2E_${who.toUpperCase()}_USERNAME and _PASSWORD in ${envFile}; e2e/README.md says how.`);
	}
	return u;
}
