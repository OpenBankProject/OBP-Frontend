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
import type { OBPBGConsentAccess } from '$lib/obp/types';

/**
 * Account scope of a Berlin Group consent, as the pages that confirm or refuse one need it.
 *
 * A Berlin Group consent says which accounts it covers in one of three ways:
 * - it names them (IBANs in `accounts`, `balances` and/or `transactions`), which OBP-API resolved
 *   when the TPP created the consent and checks against the PSU's holdings at SCA;
 * - it asks for a global scope (`availableAccounts`, `availableAccountsWithBalance`, `allPsd2`),
 *   which OBP-API binds to the PSU's own accounts when SCA succeeds;
 * - it is "bank offered": the lists are present but empty, and the PSU picks the accounts here.
 *
 * Only the last one leaves anything for the PSU to choose, so it is the only one where Portal
 * writes account access before SCA. The decision is always made from the consent the server
 * fetched, never from fields the browser posted.
 */

/** An account of the PSU that Berlin Group can address, i.e. one with an IBAN routing. */
export interface PsuIbanAccount {
	accountId: string;
	bankId: string;
	iban: string;
	label: string;
}

const GLOBAL_SCOPE_KEYS = ['availableAccounts', 'availableAccountsWithBalance', 'allPsd2'] as const;
const LIST_KEYS = ['accounts', 'balances', 'transactions'] as const;

/** Uppercase, no spaces: the form IBANs are compared in. */
export function normaliseIban(iban: string | null | undefined): string {
	return (iban ?? '').replace(/\s+/g, '').toUpperCase();
}

/** A global scope a consent asks for, e.g. `{ key: 'allPsd2', value: 'allAccounts' }`. */
export interface GlobalScope {
	key: (typeof GLOBAL_SCOPE_KEYS)[number];
	value: string;
}

/** The global scope the consent asks for, or null when it asks for none. */
export function globalScopeOf(access: OBPBGConsentAccess | null | undefined): GlobalScope | null {
	const a = (access ?? {}) as Record<string, unknown>;
	const key = GLOBAL_SCOPE_KEYS.find((k) => typeof a[k] === 'string' && (a[k] as string) !== '');
	return key ? { key, value: a[key] as string } : null;
}

/** True when the consent asks for a global scope that OBP-API binds itself at SCA. */
export function hasGlobalScope(access: OBPBGConsentAccess | null | undefined): boolean {
	return globalScopeOf(access) !== null;
}

/**
 * True when the consent is bank offered: no global scope, no IBAN named anywhere, and at least one
 * of accounts / balances / transactions present as an empty list.
 */
export function needsPsuAccountSelection(access: OBPBGConsentAccess | null | undefined): boolean {
	if (!access || hasGlobalScope(access)) return false;
	const lists = LIST_KEYS.map((key) => access[key]).filter(Array.isArray);
	return lists.length > 0 && lists.every((list) => list.length === 0);
}

/** The PSU's accounts that carry an IBAN, from the `accounts` of GET /my/accounts. */
export function psuIbanAccountsOf(accounts: any[] | null | undefined): PsuIbanAccount[] {
	return (accounts ?? [])
		.map((account: any) => {
			const ibanRouting = (account?.account_routings ?? []).find((r: any) => r?.scheme === 'IBAN');
			return {
				accountId: account?.id ?? '',
				bankId: account?.bank_id ?? '',
				iban: ibanRouting?.address ?? '',
				label: account?.label || account?.id || ''
			};
		})
		.filter((account) => account.iban !== '');
}

/** The bank a consent's views point at, or '' when it has none (a bank-offered consent before selection). */
export function consentBankIdOf(jwtPayload: any): string {
	const views: any[] = Array.isArray(jwtPayload?.views) ? jwtPayload.views : [];
	return (
		views
			.map((view) => view?.bank_id)
			.find((bankId) => typeof bankId === 'string' && bankId !== '') ?? ''
	);
}

export type BankOfferedSelection =
	| { ok: true; bankId: string; access: Record<string, { iban: string }[]> }
	| { ok: false; message: string };

/**
 * The account access to write for a bank-offered consent from the IBANs the PSU ticked.
 *
 * Every ticked IBAN must be one of the PSU's own accounts, and they must all be at one bank: the
 * consent is given to one ASPSP, and OBP-API refuses a choice that spans banks.
 * Which lists are filled comes from the consent, not from the form: an empty `balances` list asks
 * for balances on whatever the PSU picks, an absent one does not.
 */
export function bankOfferedSelection(
	access: OBPBGConsentAccess,
	selectedIbans: string[],
	psuAccounts: PsuIbanAccount[]
): BankOfferedSelection {
	const selected = [...new Set(selectedIbans.map(normaliseIban).filter((iban) => iban !== ''))];
	if (selected.length === 0) {
		return { ok: false, message: 'Please select at least one account to grant access to.' };
	}

	const byIban = new Map(psuAccounts.map((account) => [normaliseIban(account.iban), account]));
	const chosen = selected.map((iban) => byIban.get(iban));
	if (chosen.some((account) => account === undefined)) {
		return { ok: false, message: 'One of the selected accounts is not one of your accounts.' };
	}

	const banks = [...new Set(chosen.map((account) => account!.bankId))];
	if (banks.length !== 1 || banks[0] === '') {
		return { ok: false, message: 'Please select accounts at one bank only.' };
	}

	// The IBAN as the bank records it, not as it was typed into the form.
	const ibanObjects = chosen.map((account) => ({ iban: account!.iban }));
	// Only the lists the consent has: OBP-API refuses one it does not have (OBP-35063).
	const result: Record<string, { iban: string }[]> = {};
	for (const key of LIST_KEYS) {
		if (Array.isArray(access[key])) result[key] = ibanObjects;
	}
	return { ok: true, bankId: banks[0], access: result };
}
