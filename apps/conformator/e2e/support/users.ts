/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { e2eDir, env, requireUser, type Who } from './env';

// Where each test user's logged-in browser state is kept between the log-in step and the stories. Git ignores it.
export const authFile = (who: Who): string => resolve(e2eDir, '.auth', `${who}.json`);

/** Logs a test user in through OBP-OIDC's sign-in page, starting from Conformator. */
export async function logIn(page: Page, who: Who): Promise<void> {
	const user = requireUser(who);
	await page.goto('/login?return_to=/setup');
	// With one provider, Conformator goes straight on to OBP-OIDC.
	await page.waitForURL(/\/obp-oidc\/auth/);
	await page.locator('#username').fill(user.username);
	await page.locator('#password').fill(user.password);
	const provider = page.locator('select#provider');
	if (env.oidcProvider && (await provider.count())) await provider.selectOption(env.oidcProvider);
	await page.locator('button[type=submit]').click();
	await page.waitForURL((url) => url.origin === new URL(env.baseUrl).origin && !url.pathname.startsWith('/login'));
	await expect(page.getByTestId('header-username')).toHaveText(user.username);
}

export interface Session {
	context: BrowserContext;
	page: Page;
}

/** A new browser context logged in as one test user, or anonymous when who is undefined. */
export async function openAs(browser: Browser, who?: Who): Promise<Session> {
	const context = await browser.newContext({
		baseURL: env.baseUrl,
		locale: 'en-US',
		storageState: who ? authFile(who) : undefined
	});
	return { context, page: await context.newPage() };
}

/** Today plus a number of days, as YYYY-MM-DD in UTC. */
export function isoDateInDays(days: number): string {
	return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** A short, unique, upper-case tag for the records one test run makes, so runs do not collide. */
export const RUN_TAG = Date.now().toString(36).toUpperCase();
