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
import { json } from '@sveltejs/kit';
import { healthCheckRegistry, summarizeHealth } from '@obp/shared/health-check';
import type { RequestHandler } from './$types';

/** GET /backend/status: the latest result of each registered health check. The Opey chat reads its "Opey (server)" light from here. */
export const GET: RequestHandler = async () =>
	json({
		...summarizeHealth(healthCheckRegistry.getSnapshots()),
		build: { version: __APP_VERSION__, commit: __GIT_COMMIT__, branch: __GIT_BRANCH__, buildTime: __BUILD_TIME__ }
	});
