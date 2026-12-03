/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { defineConfig } from '@playwright/test';
import { env } from './e2e/support/env';

// End-to-end tests against a running Conformator, runner, OBP-API and OBP-OIDC. e2e/README.md says how to start them.
// The tests share records (a participant, its runs, a submission), so they run one at a time, in order.
export default defineConfig({
	testDir: 'e2e',
	fullyParallel: false,
	workers: 1,
	timeout: 180_000,
	expect: { timeout: 15_000 },
	reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
	use: {
		baseURL: env.baseUrl,
		locale: 'en-US',
		headless: true,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [
		{ name: 'log in', testMatch: /auth\.setup\.ts/ },
		{ name: 'stories', testMatch: /\.spec\.ts/, dependencies: ['log in'] }
	]
});
