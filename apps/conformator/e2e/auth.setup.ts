/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { test as setup } from '@playwright/test';
import type { Who } from './support/env';
import { authFile, logIn } from './support/users';

// Logs each test user in once, and keeps the browser state for the stories.
for (const who of ['staff', 'approver', 'participant'] as Who[]) {
	setup(`log in as the ${who} test user`, async ({ page }) => {
		await logIn(page, who);
		await page.context().storageState({ path: authFile(who) });
	});
}
