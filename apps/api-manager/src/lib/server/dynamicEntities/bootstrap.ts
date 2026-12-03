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
import { createLogger } from '@obp/shared/utils';
const logger = createLogger('DynamicEntityBootstrap');

/** One dynamic entity (or group of them) the app needs, and what to say when it is missing. */
export interface BootstrapTask {
  name: string;
  run: () => Promise<boolean>;
  warning: string;
}

const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 10 * 60_000;

/**
 * Run every task now, then retry the ones that failed with a growing delay
 * until all of them have succeeded. Resolves when the first round is done.
 */
export async function bootstrapDynamicEntities(
  tasks: BootstrapTask[],
  firstRetryMs = FIRST_RETRY_MS,
  maxRetryMs = MAX_RETRY_MS
): Promise<void> {
  // names that already exist, and names already warned about
  const done = new Set<string>();
  const warned = new Set<string>();

  const runPending = async () => {
    for (const task of tasks) {
      if (done.has(task.name)) continue;
      let ok = false;
      try {
        ok = await task.run();
      } catch (e) {
        logger.debug(`Bootstrap of ${task.name} threw:`, e);
      }
      if (ok) {
        if (warned.has(task.name)) logger.info(`${task.name} now exists.`);
        done.add(task.name);
      } else if (!warned.has(task.name)) {
        // warn once; later retries stay quiet
        warned.add(task.name);
        logger.warn(task.warning);
      }
    }
  };

  // try again later, waiting twice as long each time, until all exist
  const scheduleRetry = (delay: number) => {
    if (done.size === tasks.length) return;
    const timer = setTimeout(async () => {
      await runPending();
      scheduleRetry(Math.min(delay * 2, maxRetryMs));
    }, delay);
    timer.unref?.();
  };

  await runPending();
  scheduleRetry(firstRetryMs);
}
