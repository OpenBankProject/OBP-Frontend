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
import { externalRedirectProblem } from '@obp/shared/utils';
import type { RequestEvent, Actions } from '@sveltejs/kit';
import { redirect, isRedirect } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { obp_requests } from '$lib/obp/requests';
import { OBPRequestError } from '@obp/shared/obp';

const logger = createLogger('ConfirmBGPayment');

/**
 * This page is where a PSU authorises a Berlin Group payment that a TPP initiated with its own client
 * token (the Redirect SCA approach). OBP-API answers such an initiation with a scaRedirect link to this
 * page, built from its psu_make_payment_sca_redirect_url prop with the payment id in place of PLACEHOLDER.
 *
 * The PSU, signed in here, sees the payment, starts the authorisation (OBP-API then sends a one-time
 * code), enters the code, and returns to the TPP-Redirect-URI the TPP sent. Refusing returns them to the
 * TPP-Nok-Redirect-URI, or to the TPP-Redirect-URI when the TPP sent no Nok address. OBP-API shows this
 * page the payment and the TPP addresses only because Portal's consumer is listed in
 * sca_front_end_consumer_ids.
 */

/** Only single SEPA credit transfers are lodged this way. */
function paymentPath(paymentId: string): string {
	return `/berlin-group/v1.3/payments/sepa-credit-transfers/${encodeURIComponent(paymentId)}`;
}

/** NextGenPSD2 makes X-Request-ID mandatory, and OBP-API refuses a Berlin Group call without one. */
function berlinGroupRequestHeaders(): Record<string, string> {
	return { 'X-Request-ID': randomUUID() };
}

function reason(e: unknown, fallback: string): string {
	return e instanceof OBPRequestError ? e.message : fallback;
}

export interface PaymentSummary {
	amount: string;
	currency: string;
	debtorIban: string;
	creditorIban: string;
	creditorName: string;
	remittance: string;
	status: string;
}

function summaryOf(payment: any): PaymentSummary {
	return {
		amount: String(payment?.instructedAmount?.amount ?? ''),
		currency: String(payment?.instructedAmount?.currency ?? ''),
		debtorIban: String(payment?.debtorAccount?.iban ?? ''),
		creditorIban: String(payment?.creditorAccount?.iban ?? ''),
		creditorName: String(payment?.creditorName ?? ''),
		remittance: String(payment?.remittanceInformationUnstructured ?? ''),
		status: String(payment?.transactionStatus ?? '')
	};
}

interface PaymentRedirects {
	/** The TPP-Redirect-URI when present and allowed, else ''. */
	tppRedirectUri: string;
	/** The TPP-Nok-Redirect-URI, else the TPP-Redirect-URI, when allowed; else ''. */
	nokRedirectUri: string;
	/** Why a TPP-Redirect-URI that was present is not used, or null. */
	tppRedirectUriProblem: string | null;
}

/**
 * The TPP addresses OBP-API returns in the payment's _links. They are checked again here, as on the
 * consent pages, because a payment lodged before OBP-API checked them can still carry an unsafe one.
 */
function redirectsOf(payment: any): PaymentRedirects {
	const href = (name: string): string => String(payment?._links?.[name]?.href ?? '').trim();
	const allowedOrEmpty = (value: string): string => (value && externalRedirectProblem(value) === null ? value : '');
	const rawOk = href('tppRedirect');
	const rawNok = href('tppNokRedirect');
	const tppRedirectUri = allowedOrEmpty(rawOk);
	return {
		tppRedirectUri,
		nokRedirectUri: rawNok ? allowedOrEmpty(rawNok) : tppRedirectUri,
		tppRedirectUriProblem: rawOk ? externalRedirectProblem(rawOk) : null
	};
}

function tokenOf(event: { locals: App.Locals }): string | undefined {
	return event.locals.session.data.oauth?.access_token;
}

async function readPayment(paymentId: string, token: string) {
	return obp_requests.get(paymentPath(paymentId), token, berlinGroupRequestHeaders());
}

/**
 * Where a payment stands, from its Berlin Group transactionStatus. OBP-API shows a payment that waits
 * for the PSU as RCVD, an executed one as ACCP (COMPLETED), and one whose SCA failed as REJECTED.
 */
type PaymentState = 'waiting' | 'executed' | 'rejected' | 'cancelled' | 'other';

const EXECUTED_STATUSES = ['ACCC', 'ACCP', 'ACSC', 'ACSP', 'ACTC', 'ACWC', 'ACWP', 'PART', 'COMPLETED'];

function paymentStateOf(status: unknown): PaymentState {
	const code = String(status ?? '').toUpperCase();
	if (code === 'RCVD' || code === 'INITIATED') return 'waiting';
	if (EXECUTED_STATUSES.includes(code)) return 'executed';
	if (code === 'RJCT' || code === 'REJECTED') return 'rejected';
	if (code === 'CANC' || code === 'CANCELLED') return 'cancelled';
	return 'other';
}

/** The payment, or null when it cannot be read; the caller decides what a failed read means. */
async function tryReadPayment(paymentId: string, token: string): Promise<any | null> {
	try {
		return await readPayment(paymentId, token);
	} catch (e) {
		logger.warn('Could not read BG payment:', e);
		return null;
	}
}

/** The TPP addresses of a payment already read, or read now; none when it cannot be read. */
async function redirectsFor(payment: any | null, paymentId: string, token: string): Promise<PaymentRedirects> {
	return redirectsOf(payment ?? (await tryReadPayment(paymentId, token)));
}

/** Forget the remembered authorisation, so the next payment starts its own. */
async function forgetAuthorisation(event: { locals: App.Locals }) {
	const { bgPaymentAuthorisation, ...rest } = event.locals.session.data;
	await event.locals.session.setData(rest);
	await event.locals.session.save();
}

export async function load(event: RequestEvent) {
	const paymentId = event.url.searchParams.get('paymentId') ?? '';
	const empty = { paymentId, payment: null, state: 'other' as PaymentState, canAct: false, authorisationId: '', tppRedirectUri: '', tppRedirectUriProblem: null };
	if (!paymentId) {
		return { ...empty, loadError: 'Missing required parameter: paymentId.' };
	}
	const token = tokenOf(event);
	if (!token) {
		return { ...empty, loadError: 'No access token found in session.' };
	}
	try {
		const payment = await readPayment(paymentId, token);
		const redirects = redirectsOf(payment);
		const state = paymentStateOf(payment?.transactionStatus);
		// Starting an authorisation sends a new code, so it is the PSU's explicit step (the start
		// action), never a side effect of rendering. Once started, the id is reused until the payment
		// is confirmed, so a mistyped code can be retried with the code the PSU already holds.
		const started = event.locals.session.data.bgPaymentAuthorisation;
		return {
			paymentId,
			payment: summaryOf(payment),
			// Continue and Decline only make sense while the payment waits for the PSU; otherwise the
			// page shows where it stands.
			state,
			canAct: state === 'waiting',
			authorisationId: started?.paymentId === paymentId ? started.authorisationId : '',
			tppRedirectUri: redirects.tppRedirectUri,
			tppRedirectUriProblem: redirects.tppRedirectUriProblem
		};
	} catch (e) {
		logger.error('Error reading BG payment:', e);
		return { ...empty, loadError: reason(e, 'Failed to read the payment.') };
	}
}

export const actions = {
	/** Start the authorisation: OBP-API checks that this PSU may pay from the account and sends a code. */
	start: async (event) => {
		const paymentId = String((await event.request.formData()).get('paymentId') ?? '');
		const token = tokenOf(event);
		if (!paymentId || !token) {
			return { message: 'Cannot start: the session or the payment id is missing.' };
		}
		try {
			const started = await obp_requests.post(
				`${paymentPath(paymentId)}/authorisations`,
				{},
				token,
				berlinGroupRequestHeaders()
			);
			await event.locals.session.setData({
				...event.locals.session.data,
				bgPaymentAuthorisation: { paymentId, authorisationId: started.authorisationId }
			});
			// setData only changes the session in memory; save() writes it to the store.
			await event.locals.session.save();
			return { message: '', codeSent: true };
		} catch (e) {
			logger.error('Error starting BG payment authorisation:', e);
			return { message: reason(e, 'Failed to start the payment authorisation.') };
		}
	},

	/** Answer the challenge; on success the payment is executed and the PSU goes back to the TPP. */
	confirm: async (event) => {
		const formData = await event.request.formData();
		const paymentId = String(formData.get('paymentId') ?? '');
		const otp = String(formData.get('otp') ?? '').trim();
		const token = tokenOf(event);
		if (!token) {
			return { message: 'No access token found in session.' };
		}
		if (!paymentId) {
			return { message: 'Start the authorisation first, then enter the code you receive.' };
		}
		const started = event.locals.session.data.bgPaymentAuthorisation;
		try {
			// A payment already executed means this is a second submission of a code that worked, so the
			// PSU goes on to the TPP rather than seeing an error.
			const before = await tryReadPayment(paymentId, token);
			const state = before ? paymentStateOf(before.transactionStatus) : null;
			if (state === 'executed') {
				if (started?.paymentId === paymentId) await forgetAuthorisation(event);
				const { tppRedirectUri } = redirectsOf(before);
				if (tppRedirectUri) {
					redirect(303, tppRedirectUri);
				}
				return { message: '', done: true };
			}
			if (state && state !== 'waiting') {
				return { message: `This payment can no longer be authorised. Status: ${before.transactionStatus}.` };
			}

			if (!otp) {
				return { message: 'Please enter the code.' };
			}
			// The authorisation comes from the session, not the form, so it is always the one this PSU started.
			if (started?.paymentId !== paymentId) {
				return { message: 'Start the authorisation first, then enter the code you receive.' };
			}
			const result = await obp_requests.put(
				`${paymentPath(paymentId)}/authorisations/${encodeURIComponent(started.authorisationId)}`,
				{ scaAuthenticationData: otp },
				token,
				berlinGroupRequestHeaders()
			);
			if (result?.scaStatus === 'failed') {
				// OBP-API has rejected the payment; another code cannot change that.
				await forgetAuthorisation(event);
				const { nokRedirectUri } = await redirectsFor(before, paymentId, token);
				if (nokRedirectUri) {
					redirect(303, nokRedirectUri);
				}
				return { message: '', failed: true };
			}
			if (result?.scaStatus !== 'finalised') {
				return { message: `The code was not accepted. Status: ${result?.scaStatus ?? 'unknown'}` };
			}
			// The payment is executed from here on: a failed read only costs the way back to the TPP.
			await forgetAuthorisation(event);
			const { tppRedirectUri } = await redirectsFor(before, paymentId, token);
			if (tppRedirectUri) {
				redirect(303, tppRedirectUri);
			}
			return { message: '', done: true };
		} catch (e) {
			if (isRedirect(e)) throw e;
			logger.error('Error confirming BG payment:', e);
			return { message: reason(e, 'Failed to verify the code.') };
		}
	},

	/**
	 * Decline: the payment is cancelled at OBP-API (the Berlin Group DELETE on the payment), so it can
	 * no longer be authorised, and the PSU returns to the TPP's Nok address.
	 */
	refuse: async (event) => {
		const paymentId = String((await event.request.formData()).get('paymentId') ?? '');
		const token = tokenOf(event);
		if (!paymentId || !token) {
			return { message: 'Cannot refuse: the session or the payment id is missing.' };
		}
		try {
			// 204 means cancelled. 202 means the cancel itself needs an authorisation, which only a
			// payment past RCVD asks for, so it is not cancelled yet.
			const cancel = await obp_requests.delete(paymentPath(paymentId), token, berlinGroupRequestHeaders());
			if (cancel && paymentStateOf(cancel.transactionStatus) !== 'cancelled') {
				return { message: `The payment is not cancelled. Status: ${cancel.transactionStatus ?? 'unknown'}` };
			}
		} catch (e) {
			logger.error('Error cancelling BG payment:', e);
			return { message: reason(e, 'Failed to cancel the payment.') };
		}
		if (event.locals.session.data.bgPaymentAuthorisation?.paymentId === paymentId) {
			await forgetAuthorisation(event);
		}
		const { nokRedirectUri } = await redirectsFor(null, paymentId, token);
		if (nokRedirectUri) {
			redirect(303, nokRedirectUri);
		}
		return { message: '', refused: true };
	}
} satisfies Actions;
