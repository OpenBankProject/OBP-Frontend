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
const logger = createLogger('ConfirmBGConsentRequest');
import type { RequestEvent, Actions } from '@sveltejs/kit';
import { redirect, isRedirect } from '@sveltejs/kit';
import { obp_requests } from '$lib/obp/requests';
import { OBPRequestError } from '@obp/shared/obp';
import type { OBPBGConsentAccess } from '$lib/obp/types';
import { env } from '$env/dynamic/private';
import { decodeJwtPayload, tppRedirectsOf } from '$lib/server/bgConsentRedirects';
import {
	bankOfferedSelection,
	consentBankIdOf,
	needsPsuAccountSelection,
	psuIbanAccountsOf
} from '$lib/server/bgConsentAccess';

export async function load(event: RequestEvent) {
	const consentId = event.url.searchParams.get('CONSENT_ID');


	const emptyResult = {
		consentId: consentId || '',
		consent: null,
		access: {} as OBPBGConsentAccess,
		validUntil: '',
		consumerName: '',
		userIbans: [] as any[],
		needsAccountSelection: false,
		allAccountsRequested: false,
		hasAccountAccess: false,
		hasBalanceAccess: false,
		hasTransactionAccess: false,
		preSelectedIbans: [] as string[],
	};

	if (!consentId) {
		return { ...emptyResult, loadError: 'Missing required parameter: CONSENT_ID.' };
	}

	const token = event.locals.session.data.oauth?.access_token;
	if (!token) {
		return { ...emptyResult, loadError: 'Unauthorized: No access token found in session.' };
	}

	try {
		// Step 1: Get consent details
		const consent = await obp_requests.get(
			`/obp/v5.1.0/user/current/consents/${consentId}`,
			token
		);

		// Step 2: Decode JWT
		const jwtPayload = decodeJwtPayload(consent.jwt);
		const access: OBPBGConsentAccess = jwtPayload.access || {};
		const requestHeaders = jwtPayload.request_headers || [];
		const validUntil = jwtPayload.validUntil || '';

		// Step 3: Get consumer/TPP name
		let consumerName = 'Unknown Application';
		try {
			const consumer = await obp_requests.get(
				`/obp/v5.1.0/management/consumers/${consent.consumer_id}`,
				token
			);
			consumerName = consumer.app_name || 'Unknown Application';
		} catch (e) {
			logger.warn('Could not fetch consumer details:', e);
		}

		// Step 4: Get user's accounts for IBAN selection
		let userAccounts: any[] = [];
		try {
			const accountsResponse = await obp_requests.get('/obp/v5.1.0/my/accounts', token);
			userAccounts = accountsResponse.accounts || [];
		} catch (e) {
			logger.warn('Could not fetch user accounts:', e);
		}

		const userIbans = psuIbanAccountsOf(userAccounts);

		const needsAccountSelection = needsPsuAccountSelection(access);
		const allAccountsRequested = access.availableAccounts === 'allAccounts';
		const hasAccountAccess = !!access.accounts;
		const hasBalanceAccess = !!access.balances;
		const hasTransactionAccess = !!access.transactions;

		let preSelectedIbans: string[] = [];
		if (allAccountsRequested) {
			preSelectedIbans = userIbans.map((a: any) => a.iban);
		} else if (!needsAccountSelection) {
			// Every IBAN the consent names, whichever list it is in: a consent for balances only
			// names its accounts in `balances`.
			const named = [access.accounts, access.balances, access.transactions]
				.flatMap((list) => (Array.isArray(list) ? list : []))
				.map((a: any) => a?.iban)
				.filter((iban: unknown): iban is string => typeof iban === 'string' && iban !== '');
			preSelectedIbans = [...new Set(named)];
		}

		return {
			consentId,
			consent,
			access,
			validUntil,
			consumerName,
			userIbans,
			needsAccountSelection,
			allAccountsRequested,
			hasAccountAccess,
			hasBalanceAccess,
			hasTransactionAccess,
			preSelectedIbans,
			};
	} catch (e) {
		logger.error('Error loading BG consent request:', e);
		let errorMessage = 'Could not fetch consent details.';
		if (e instanceof OBPRequestError) {
			errorMessage = e.message;
		}
		return { ...emptyResult, loadError: errorMessage };
	}
}


/** The consent as the PSU may read it, with its decoded JWT payload. */
async function fetchConsent(consentId: string, token: string) {
	const consent = await obp_requests.get(`/obp/v5.1.0/user/current/consents/${consentId}`, token);
	return { consent, jwtPayload: decodeJwtPayload(consent?.jwt) };
}

export const actions = {
	confirm: async ({ request, locals }) => {
		const formData = await request.formData();
		const consentId = formData.get('consentId') as string;
		const selectedIbans = formData.getAll('selectedIbans') as string[];

		if (!consentId) {
			return { message: 'Missing consent id.' };
		}

		const token = locals.session.data.oauth?.access_token;
		if (!token) {
			return { message: 'No access token found in session.' };
		}

		try {
			// What the consent covers is read from the consent, not from the form. A consent that
			// names its accounts, or asks for all of them, leaves nothing for the PSU to choose:
			// OBP-API resolved the named IBANs when the TPP created it and checks them against the
			// PSU's holdings when SCA starts, and it binds a global scope to the PSU's accounts when
			// SCA succeeds. Rewriting the scope here would only let a posted form change what the
			// TPP asked for, so any selection posted for such a consent is ignored.
			const { jwtPayload } = await fetchConsent(consentId, token);
			const access: OBPBGConsentAccess = jwtPayload.access || {};

			if (needsPsuAccountSelection(access)) {
				// Bank-offered consent: the PSU picks the accounts, and they must be the PSU's own.
				const accountsResponse = await obp_requests.get('/obp/v5.1.0/my/accounts', token);
				const selection = bankOfferedSelection(
					access,
					selectedIbans,
					psuIbanAccountsOf(accountsResponse?.accounts)
				);
				if (!selection.ok) {
					return { message: selection.message };
				}

				// OBP-API has no PSU-facing way yet to record the accounts of a bank-offered consent;
				// this management endpoint is the only one, and it needs
				// CanUpdateConsentAccountAccessAtOneBank (or AtAnyBank). The bank is the one the
				// selected accounts are held at.
				await obp_requests.put(
					`/obp/v5.1.0/management/banks/${encodeURIComponent(selection.bankId)}/consents/${encodeURIComponent(consentId)}/account-access`,
					{ access: selection.access },
					token
				);
				logger.info('Updated consent account access for consent:', consentId);
			}

			redirect(303, `/confirm-bg-consent-request-sca?CONSENT_ID=${encodeURIComponent(consentId)}`);
		} catch (e) {
			if (isRedirect(e)) throw e;
			logger.error('Error confirming BG consent request:', e);
			let errorMessage = 'Failed to confirm consent request.';
			if (e instanceof OBPRequestError) {
				errorMessage =
					e.obpErrorCode === 'OBP-20006'
						? 'This consent asks you to choose the accounts, and the bank does not let you record that choice yourself yet. Please contact the bank, or ask the application to name the accounts in its request.'
						: e.message;
			}
			return { message: errorMessage };
		}
	},

	deny: async ({ request, locals }) => {
		const formData = await request.formData();
		const consentId = formData.get('consentId') as string;

		if (!consentId) {
			return { message: 'Missing consent id.' };
		}

		const token = locals.session.data.oauth?.access_token;
		if (!token) {
			return { message: 'No access token found in session.' };
		}

		try {
			// Where the PSU goes after refusing comes from the consent itself, never from the form: a
			// posted address would let whoever built the form choose the destination. The bank in the
			// path is the consent's own; DEFAULT_BANK_ID is only a fallback for a consent that names
			// no account yet.
			const { consent, jwtPayload } = await fetchConsent(consentId, token);
			const bankId = consentBankIdOf(jwtPayload) || env.DEFAULT_BANK_ID || '';
			if (!bankId) {
				logger.error(`Consent ${consentId} names no bank and DEFAULT_BANK_ID is not set`);
				return { message: 'Cannot refuse this consent: it names no bank.' };
			}

			await obp_requests.put(
				`/obp/v5.1.0/banks/${encodeURIComponent(bankId)}/consents/${encodeURIComponent(consentId)}`,
				{ status: 'REJECTED' },
				token
			);
			logger.info('Consent rejected:', consentId);

			const { nokRedirectUri } = tppRedirectsOf(consent);
			if (nokRedirectUri) {
				redirect(303, nokRedirectUri);
			}

			return { success: true, message: 'Consent denied.' };
		} catch (e) {
			if (isRedirect(e)) throw e;
			logger.error('Error denying BG consent:', e);
			let errorMessage = 'Failed to deny consent.';
			if (e instanceof OBPRequestError) {
				errorMessage = e.message;
			}
			return { message: errorMessage };
		}
	}
} satisfies Actions;
