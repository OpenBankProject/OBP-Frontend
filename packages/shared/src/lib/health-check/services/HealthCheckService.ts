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
import { createLogger } from "$shared/utils/logger";
import { HealthCheckState, type HealthCheckSnapshot } from "../state/HealthCheckState";

const logger = createLogger('HealthCheckService');

export interface HealthCheckOptions {
    url: string; // URL of health check endpoint
    method?: 'GET' | 'POST' | 'HEAD';
    headers?: Record<string, string>;
    timeout?: number;
    interval?: number; // Time in ms between checks
    expectedStatus?: number[]; // Expected HTTP status code for a healthy response
    body?: any; // Optional body for POST requests
    serviceName: string; // Name of the service being checked
    details?: Record<string, string | number>; // Static metadata surfaced on the status page (e.g. resolved URLs)
}

export class HealthCheckService {
    protected state: HealthCheckState;
    private checkInterval: ReturnType<typeof setInterval> | null = null;
    private abortController: AbortController | null = null;
    private options: HealthCheckOptions;

    constructor(options: HealthCheckOptions) {
        this.options = {
            method: 'GET',
            headers: {},
            timeout: 5000,
            interval: 60000, // Default: check every 60 seconds
            expectedStatus: [200, 201, 204],
            body: '',
            ...options
        };

        // Initialize state
        this.state = new HealthCheckState();
        this.state.setSnapshot({
            service: this.options.serviceName,
            status: 'unknown',
            intervalMs: this.options.interval,
            ...(this.options.details ? { details: this.options.details } : {})
        })

        logger.info(`HealthCheckService for ${this.options.serviceName} initialized. Checks every ${this.options.interval} ms once started`);
    }

    subscribe(callback: (snapshot: HealthCheckSnapshot) => void): void {
        this.state.subscribe(callback);
    }

    /**
     *  
    * Start periodic health checks
    */
    start(): void {
        if (this.checkInterval) {
            logger.warn(`HealthCheckService for ${this.options.serviceName} is already running.`);
            return;
        }

        // Perform an immediate check, then start interval. A check that throws
        // (rather than recording an unhealthy snapshot) must never become an
        // unhandled rejection — that would kill the Node process.
        const guardedCheck = () =>
            Promise.resolve()
                .then(() => this.performCheck())
                .catch((err) =>
                    logger.error(`Health check for ${this.options.serviceName} threw:`, err)
                );
        guardedCheck(); // NOSONAR — guardedCheck already ends with .catch, so failures are logged

        this.checkInterval = setInterval(guardedCheck, this.options.interval);
    }

    /**
     * Stop periodic health checks and abort any ongoing check
     */
    stop(): void {
        if (this.checkInterval) {
            clearInterval(this.checkInterval);
            this.checkInterval = null;
            logger.info(`HealthCheckService for ${this.options.serviceName} stopped.`);
        }

        // Abort any ongoing request
        if (this.abortController) {
            this.abortController.abort();
            this.abortController = null;
        }
    }


    /**
     * Perform a single health check
     */
    async performCheck(): Promise<void> {
        const startTime = performance.now();

        // Create an abort controller for the check request
        this.abortController = new AbortController();

        try {
            const timeoutId = setTimeout(() => {
                if (this.abortController) {
                    // no reason given, so fetch fails with an error the catch names as a timeout
                    this.abortController.abort();
                }
            }, this.options.timeout);

            const response = await fetch(this.options.url, {
                method: this.options.method,
                headers: this.options.headers,
                body: this.options.method !== 'GET' && this.options.method !== 'HEAD' ? this.options.body : undefined,
                signal: this.abortController.signal,
            });

            clearTimeout(timeoutId);

            const responseTimeMs = performance.now() - startTime;

            const isHealthy = this.options.expectedStatus?.includes(response.status);

            if (isHealthy) {
                logger.debug(`HealthCheckService for ${this.options.serviceName} succeeded with status ${response.status} in ${responseTimeMs.toFixed(2)} ms`);
                this.state.setSnapshot({
                    service: this.options.serviceName,
                    status: 'healthy',
                    responseTimeMs: Math.round(responseTimeMs),
                });
            } else {
                logger.warn(`HealthCheckService for ${this.options.serviceName} returned unexpected status ${response.status} in ${responseTimeMs.toFixed(2)} ms`);
                this.state.setSnapshot({
                    service: this.options.serviceName,
                    status: 'unhealthy',
                    responseTimeMs: Math.round(responseTimeMs),
                    error: `Unexpected status code: ${response.status}`
                });
            }
        } catch (error) {
            const responseTimeMs = performance.now() - startTime;

            // by name, not instanceof: an abort reason is a DOMException, which some runtimes do not derive from Error
            let errorMessage = 'Unknown error';
            if ((error as { name?: unknown } | null)?.name === 'AbortError') {
                errorMessage = 'Request timeout';
            } else if (error instanceof Error) {
                errorMessage = error.message;
            }

            const failMessage = `HealthCheckService for ${this.options.serviceName} failed: ${errorMessage} after ${responseTimeMs.toFixed(2)} ms`;
            // a failure already reported is logged quietly until the service recovers
            if (this.getSnapshot().status === 'unhealthy') {
                logger.debug(failMessage);
            } else {
                logger.warn(failMessage);
            }
            this.state.setSnapshot({
                service: this.options.serviceName,
                status: 'unhealthy',
                responseTimeMs: Math.round(responseTimeMs),
                error: errorMessage
            });
        } finally {
            this.abortController = null;
        }
    }

    /**
     * Get the current health check snapshot
     */
    getSnapshot(): HealthCheckSnapshot {
        return { ...this.state['snapshot'] };
    }

    getName(): string {
        return this.options.serviceName;
    }

    /**
     * Check if the health check is currently running
     */
    isHealthCheckRunning(): boolean {
        return this.checkInterval !== null;
    }

}