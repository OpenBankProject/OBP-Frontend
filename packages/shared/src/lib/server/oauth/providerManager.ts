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
import { type OAuth2ProviderFactory, type WellKnownUri } from './providerFactory';

const logger = createLogger('OAuthProviderManager');

/**
 * Minimal request interface so apps can pass their own obp_requests
 * instance without depending on a concrete class from this package
 */
export interface WellKnownRequests {
	get(path: string): Promise<any>;
}

export interface OAuth2ProviderManagerOptions {
	/** OBP endpoint listing the OIDC providers, e.g. '/obp/v6.0.0/well-known' */
	wellKnownEndpoint?: string;
}

export interface ProviderStatus {
	provider: string;
	url?: string;
	status: 'available' | 'unavailable';
	error?: string;
}

// The manager started last for each well-known endpoint. A dev-server reload
// re-evaluates the app module and builds a new manager while the old one's
// timers keep running; start() shuts the previous one down.
const ACTIVE_MANAGERS = Symbol.for('obp.oauth2ProviderManager.active');
type ActiveManagers = Map<string, OAuth2ProviderManager>;

// Key in the logged states for the well-known fetch itself, not a provider
const WELL_KNOWN_KEY = '__well-known__';

interface OAuthProviderStatus {
	ready: boolean;
	error?: any;
	providers: ProviderStatus[];
}

export class OAuth2ProviderManager {
	private status: OAuthProviderStatus = {
		ready: false,
		providers: []
	};
	private retryIntervalId: NodeJS.Timeout | null = null;
	private retryIntervalMs: number = 30000; // Retry every 30 seconds
	private refreshIntervalId: NodeJS.Timeout | null = null;
	private refreshIntervalMs: number = 60000; // Refresh provider status every 60 seconds
	private definedProviders: string[] = [];
	// The providers OBP reported on its last successful well-known fetch
	private reportedWellKnownUris: WellKnownUri[] = [];
	private wellKnownEndpoint: string;
	// Last logged state per provider, plus the last summary and refresh error, so the
	// 60s refresh only logs when something changes
	private loggedProviderStates = new Map<string, string>();
	private loggedSummary: string | null = null;
	private loggedRefreshError: string | null = null;

	constructor(
		private factory: OAuth2ProviderFactory,
		private obpRequests: WellKnownRequests,
		options: OAuth2ProviderManagerOptions = {}
	) {
		this.wellKnownEndpoint = options.wellKnownEndpoint ?? '/obp/v5.1.0/well-known';
		// Initialize with all known/configured providers from the factory
		this.definedProviders = factory.getSupportedProviders();
		this.initializeProviderStatuses();
	}

	/**
	 * Initialize provider statuses for all defined providers
	 */
	private initializeProviderStatuses() {
		this.status.providers = this.definedProviders.map((provider) => ({
			provider,
			status: 'unavailable' as const,
			error: 'Provider not yet checked'
		}));
	}

	/**
	 * Fetches all well-known URIs from the OBP API
	 */
	async fetchWellKnownUris(): Promise<WellKnownUri[]> {
		// the caller logs a failure, once per change
		const response = await this.obpRequests.get(this.wellKnownEndpoint);
		return response.well_known_uris;
	}

	/**
	 * Initializes all available OAuth2 providers from well-known URIs
	 * Also tracks providers that failed to initialize
	 */
	async initOauth2Providers() {
		const initializedProviders: WellKnownUri[] = [];
		let wellKnownUris: WellKnownUri[] = [];

		try {
			wellKnownUris = await this.fetchWellKnownUris();
			this.reportedWellKnownUris = wellKnownUris ?? [];
			logger.debug('Well-known URIs fetched successfully:', wellKnownUris);
			// say once that OBP answers again after it could not be reached
			if (this.loggedProviderStates.delete(WELL_KNOWN_KEY)) {
				logger.info(`Fetched well-known URIs from ${this.wellKnownEndpoint} again`);
			}
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : String(error);
			this.logOnChange(WELL_KNOWN_KEY, `failed: ${errorMessage}`, () =>
				logger.error(
					`Failed to fetch well-known URIs from ${this.wellKnownEndpoint}, marking all providers as unavailable: ${errorMessage}`
				)
			);
			// Mark all defined providers as unavailable due to API connectivity issues
			const detailedError = `Unable to fetch provider configuration from OBP API: ${errorMessage}`;
			this.definedProviders.forEach((provider) => {
				const existingProvider = this.status.providers.find((p) => p.provider === provider);
				if (existingProvider) {
					existingProvider.status = 'unavailable';
					existingProvider.error = detailedError;
				}
			});
			throw error;
		}

		// Process each provider from well-known URIs
		for (const providerUri of wellKnownUris) {
			const existingProvider = this.status.providers.find(
				(p) => p.provider === providerUri.provider
			);

			try {
				const oauth2Client = await this.factory.initializeProvider(providerUri);
				if (oauth2Client) {
					initializedProviders.push(providerUri);
					if (existingProvider) {
						existingProvider.status = 'available';
						existingProvider.url = providerUri.url;
						existingProvider.error = undefined;
					} else {
						this.status.providers.push({
							provider: providerUri.provider,
							url: providerUri.url,
							status: 'available'
						});
					}
					this.logOnChange(providerUri.provider, 'available', () =>
						logger.info(`Successfully initialized OAuth2 provider: ${providerUri.provider}`)
					);
				} else {
					if (existingProvider) {
						existingProvider.status = 'unavailable';
						existingProvider.url = providerUri.url;
						existingProvider.error = 'No strategy found for this provider';
					} else {
						this.status.providers.push({
							provider: providerUri.provider,
							url: providerUri.url,
							status: 'unavailable',
							error: 'No strategy found for this provider'
						});
					}
					this.logOnChange(providerUri.provider, 'no-strategy', () =>
						logger.warn(`No strategy available for provider: ${providerUri.provider}`)
					);
				}
			} catch (error) {
				const message = error instanceof Error ? error.message : 'Unknown error';
				if (existingProvider) {
					existingProvider.status = 'unavailable';
					existingProvider.url = providerUri.url;
					existingProvider.error = message;
				} else {
					this.status.providers.push({
						provider: providerUri.provider,
						url: providerUri.url,
						status: 'unavailable',
						error: message
					});
				}
				this.logOnChange(providerUri.provider, `failed: ${message}`, () =>
					logger.error(`Failed to initialize OAuth2 provider ${providerUri.provider}: ${message}`)
				);
			}
		}

		// Mark defined providers not found in well-known URIs as unavailable
		for (const definedProvider of this.definedProviders) {
			const foundInWellKnown = wellKnownUris.find((uri) => uri.provider === definedProvider);
			if (!foundInWellKnown) {
				const existingProvider = this.status.providers.find((p) => p.provider === definedProvider);
				if (existingProvider) {
					existingProvider.status = 'unavailable';
					existingProvider.error = 'Provider not configured in OBP API well-known endpoints';
				}
			}
		}

		const availableCount = this.status.providers.filter((p) => p.status === 'available').length;
		const unavailableCount = this.status.providers.filter((p) => p.status === 'unavailable').length;

		const availableProviders = this.status.providers
			.filter((p) => p.status === 'available')
			.map((p) => p.provider);
		const summary = `${availableCount} available (${availableProviders.join(', ')}), ${unavailableCount} unavailable`;
		const summaryChanged = summary !== this.loggedSummary;
		this.loggedSummary = summary;

		if (summaryChanged) {
			logger.info(`OAuth2 Provider Summary: ${summary}`);
		}

		if (availableCount === 0) {
			if (summaryChanged) {
				logger.error(
					'Could not initialize any OAuth2 provider. Please check your OBP configuration.'
				);
			}
			throw new Error('No OAuth2 providers could be initialized');
		}

		return initializedProviders;
	}

	/**
	 * Runs `log` only when the provider's state differs from the last one logged
	 */
	private logOnChange(provider: string, state: string, log: () => void) {
		if (this.loggedProviderStates.get(provider) !== state) {
			this.loggedProviderStates.set(provider, state);
			log();
		}
	}

	/**
	 * Attempts to initialize OAuth2 providers and updates status
	 */
	async tryInitOauth2Providers() {
		try {
			const providers = await this.initOauth2Providers();
			this.status.ready = providers.length > 0;
			this.status.error = null;

			if (this.status.ready) {
				logger.info('OAuth2 providers initialized successfully.');
				if (this.retryIntervalId) {
					clearInterval(this.retryIntervalId);
					this.retryIntervalId = null;
				}
				// Start periodic refresh to check for provider status changes
				this.startPeriodicRefresh();
			}

			return providers;
		} catch (error) {
			this.status.ready = false;
			this.status.error = error;
			// initOauth2Providers has already logged why, once per change
			logger.debug('Error initializing OAuth2 providers:', error);
			return [];
		}
	}

	/**
	 * Starts the initialization process with automatic retry
	 */
	async start() {
		const globals = globalThis as typeof globalThis & { [ACTIVE_MANAGERS]?: ActiveManagers };
		const active = (globals[ACTIVE_MANAGERS] ??= new Map());
		const previous = active.get(this.wellKnownEndpoint);
		if (previous && previous !== this) {
			previous.shutdown();
		}
		active.set(this.wellKnownEndpoint, this);

		await this.tryInitOauth2Providers();

		// Start retry interval if initialization failed
		if (!this.status.ready && !this.retryIntervalId) {
			this.retryIntervalId = setInterval(async () => {
				if (!this.status.ready) {
					logger.info('Retrying OAuth2 providers initialization...');
					await this.tryInitOauth2Providers();
				}
			}, this.retryIntervalMs);
		} else if (this.status.ready) {
			// Start periodic refresh for status monitoring
			this.startPeriodicRefresh();
		}
	}

	/**
	 * Returns all providers with their status
	 */
	getAllProviders(): ProviderStatus[] {
		return [...this.status.providers];
	}

	/**
	 * Returns only available providers
	 */
	getAvailableProviders(): ProviderStatus[] {
		return this.status.providers.filter((p) => p.status === 'available');
	}

	/**
	 * Returns only unavailable providers
	 */
	getUnavailableProviders(): ProviderStatus[] {
		return this.status.providers.filter((p) => p.status === 'unavailable');
	}

	/**
	 * Returns the current status of a single provider, reflecting the latest
	 * periodic refresh (lookup by name, not a snapshot taken at call-site setup)
	 */
	getProviderStatus(provider: string): ProviderStatus | undefined {
		return this.status.providers.find((p) => p.provider === provider);
	}

	/**
	 * Returns the providers OBP currently reports at its well-known endpoint,
	 * whether or not this app could initialise them
	 */
	getReportedProviders(): WellKnownUri[] {
		return [...this.reportedWellKnownUris];
	}

	/**
	 * Returns the legacy initialized providers format for backward compatibility
	 */
	getInitializedProviders(): WellKnownUri[] {
		return this.getAvailableProviders()
			.filter((p) => p.url)
			.map((p) => ({
				provider: p.provider,
				url: p.url!
			}));
	}

	/**
	 * Returns if the OAuth2 providers are ready
	 */
	isReady(): boolean {
		return this.status.ready;
	}

	/**
	 * Returns a list of health check entries for the available providers
	 */
	getHealthCheckEntries() {
		return this.getAvailableProviders()
			.filter((p) => p.url)
			.map((p) => ({
				serviceName: `OAuth2: ${p.provider}`,
				url: p.url!
			}));
	}

	/**
	 * Returns the number of available providers
	 */
	getProviderCount(): number {
		return this.getAvailableProviders().length;
	}

	/**
	 * Returns true if there's exactly one available provider
	 */
	hasSingleProvider(): boolean {
		return this.getProviderCount() === 1;
	}

	/**
	 * Returns true if there are multiple available providers
	 */
	hasMultipleProviders(): boolean {
		return this.getProviderCount() > 1;
	}

	/**
	 * Starts periodic refresh to monitor provider status changes
	 */
	private startPeriodicRefresh() {
		if (this.refreshIntervalId) {
			return; // Already started
		}

		this.refreshIntervalId = setInterval(async () => {
			logger.debug('Refreshing OAuth2 provider statuses...');
			try {
				await this.initOauth2Providers();
				this.loggedRefreshError = null;
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				if (message !== this.loggedRefreshError) {
					this.loggedRefreshError = message;
					logger.warn(`Provider status refresh failed: ${message}`);
				}
			}
		}, this.refreshIntervalMs);

		logger.info(`Started periodic provider status refresh every ${this.refreshIntervalMs}ms`);
	}

	/**
	 * Cleans up resources, like the retry and refresh intervals
	 */
	shutdown() {
		if (this.retryIntervalId) {
			clearInterval(this.retryIntervalId);
			this.retryIntervalId = null;
		}
		if (this.refreshIntervalId) {
			clearInterval(this.refreshIntervalId);
			this.refreshIntervalId = null;
		}
	}
}
