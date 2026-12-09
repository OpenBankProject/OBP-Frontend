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
import { createLogger } from '$shared/utils/logger';
import * as grpc from '@grpc/grpc-js';
import { type HealthCheckOptions, HealthCheckService } from '$shared/health-check/services/HealthCheckService';

const logger = createLogger('GrpcHealthCheckService');

export interface GrpcHealthCheckServiceOptions {
    serviceName: string;
    /** gRPC target as host:port (no scheme), e.g. "localhost:50051". */
    host: string;
    /** Dial with TLS channel credentials — must match how the real clients dial. */
    tls?: boolean;
    timeout?: number;
    interval?: number;
    details?: Record<string, string | number>;
}

const DEFAULT_TIMEOUT_MS = 5000;

export class GrpcHealthCheckService extends HealthCheckService {
    private host: string;
    private tls: boolean;
    private timeoutMs: number;

    constructor(options: GrpcHealthCheckServiceOptions) {
        // The fetch-based url is unused, but HealthCheckService requires it
        super({
            url: '',
            serviceName: options.serviceName,
            ...(options.interval !== undefined ? { interval: options.interval } : {}),
            ...(options.details ? { details: options.details } : {})
        } as HealthCheckOptions);
        this.host = options.host;
        this.tls = options.tls ?? false;
        this.timeoutMs = options.timeout ?? DEFAULT_TIMEOUT_MS;
    }

    /**
     * Probe the gRPC endpoint by opening a channel and waiting for it to become
     * READY. A bare grpc.Client needs no proto definition: waitForReady performs
     * the TCP + HTTP/2 handshake, which is exactly what "the gRPC service is up
     * and accepting connections" means. No RPC is invoked, so no auth is needed.
     */
    async performCheck(): Promise<void> {
        const startTime = performance.now();
        const wasUnhealthy = this.getSnapshot().status === 'unhealthy';
        let client: grpc.Client;
        try {
            client = new grpc.Client(
                this.host,
                this.tls ? grpc.credentials.createSsl() : grpc.credentials.createInsecure()
            );
        } catch (error) {
            // e.g. an unparseable target — record it instead of throwing out of the check loop
            this.state.setSnapshot({
                status: 'unhealthy',
                responseTimeMs: 0,
                error: error instanceof Error ? error.message : String(error)
            });
            logger.error(`gRPC health check for ${this.getName()} (${this.host}) failed to create client:`, error);
            return;
        }

        try {
            await new Promise<void>((resolve, reject) => {
                client.waitForReady(Date.now() + this.timeoutMs, (error) =>
                    error ? reject(error) : resolve()
                );
            });

            const responseTimeMs = Math.round(performance.now() - startTime);
            this.state.setSnapshot({
                status: 'healthy',
                responseTimeMs
            });
            const okMessage = `gRPC health check for ${this.getName()} (${this.host}) succeeded in ${responseTimeMs} ms`;
            // say so once when the service comes back, quietly otherwise
            if (wasUnhealthy) {
                logger.info(okMessage);
            } else {
                logger.debug(okMessage);
            }
        } catch (error) {
            const responseTimeMs = Math.round(performance.now() - startTime);
            const errorMessage = error instanceof Error ? error.message : String(error);
            this.state.setSnapshot({
                status: 'unhealthy',
                responseTimeMs,
                error: errorMessage
            });
            const failMessage = `gRPC health check for ${this.getName()} (${this.host}) failed: ${errorMessage}`;
            // warn only when the service goes down, not on every poll while it stays down
            if (wasUnhealthy) {
                logger.debug(failMessage);
            } else {
                logger.warn(failMessage);
            }
        } finally {
            client.close();
        }
    }
}
