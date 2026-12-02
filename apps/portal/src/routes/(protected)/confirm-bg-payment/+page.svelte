<!--
  Copyright (C) 2025-2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Affero General Public License as published by
  the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Affero General Public License for more details.

  You should have received a copy of the GNU Affero General Public License
  along with this program. If not, see <https://www.gnu.org/licenses/>.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';

	let { data, form } = $props();

	// "?/name" would replace the query string and drop paymentId, which load() needs when an action
	// does not redirect (a wrong code, for one). Keep it and append the action as "&/name".
	let actionQuery = $derived(new URLSearchParams({ paymentId: data.paymentId }).toString());
	let awaitingCode = $derived(Boolean(data.authorisationId));

	// While a form is on its way every button is disabled: a second click would send a second code,
	// or submit a code again after the payment was made.
	let pending = $state(false);
	const submitOnce: SubmitFunction = () => {
		pending = true;
		return async ({ update }) => {
			await update();
			pending = false;
		};
	};

	const finalStates: Record<string, string> = {
		executed: 'This payment has already been authorised.',
		rejected: 'This payment was rejected. Nothing was paid.',
		cancelled: 'This payment was cancelled. Nothing was paid.'
	};
	let finalState = $derived(
		finalStates[data.state] ?? 'This payment can no longer be authorised here.'
	);
</script>

<div class="mx-auto max-w-lg p-8">
	<h1 class="mb-4 text-2xl font-bold ui-text">Confirm payment</h1>

	{#if data.loadError}
		<div class="mb-4 rounded-lg border p-4 ui-tone-error" data-testid="payment-load-error">
			<p class="font-semibold ui-text-error">{data.loadError}</p>
		</div>
	{/if}

	{#if form?.message}
		<div class="mb-4 rounded-lg border p-4 ui-tone-error" data-testid="payment-error">
			<p class="font-semibold ui-text-error">{form.message}</p>
		</div>
	{/if}

	{#if form?.done}
		<p class="mb-6 ui-text" data-testid="payment-done">The payment is authorised. You can close this page.</p>
	{:else if form?.refused}
		<p class="mb-6 ui-text" data-testid="payment-refused">You declined the payment. Nothing was paid.</p>
	{:else if form?.failed}
		<p class="mb-6 ui-text" data-testid="payment-failed">
			The payment was not authorised and will not be made. You can close this page.
		</p>
	{:else if data.payment}
		<p class="mb-4 ui-muted">An application asks you to make this payment.</p>
		<dl class="mb-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border p-4 ui-panel ui-border" data-testid="payment-summary">
			<dt class="ui-muted">Amount</dt>
			<dd class="font-semibold ui-text">{data.payment.amount} {data.payment.currency}</dd>
			<dt class="ui-muted">From</dt>
			<dd class="break-all ui-text">{data.payment.debtorIban}</dd>
			<dt class="ui-muted">To</dt>
			<dd class="break-all ui-text">
				{#if data.payment.creditorName}{data.payment.creditorName}<br />{/if}{data.payment.creditorIban}
			</dd>
			{#if data.payment.remittance}
				<dt class="ui-muted">Reference</dt>
				<dd class="ui-text">{data.payment.remittance}</dd>
			{/if}
			<dt class="ui-muted">Status</dt>
			<dd class="ui-text" data-testid="payment-status">{data.payment.status}</dd>
		</dl>

		{#if !data.canAct}
			<p class="mb-4 ui-text" data-testid="payment-final-state" data-state={data.state}>
				{finalState} (Status: {data.payment.status})
			</p>
		{:else}
			{#if data.tppRedirectUriProblem}
				<p class="mb-4 text-sm ui-muted">
					The application's return address is not used ({data.tppRedirectUriProblem}); you will stay on this page.
				</p>
			{/if}

			{#if awaitingCode}
				<p class="mb-4 ui-muted">Enter the code we sent you to authorise the payment.</p>
				<form method="post" action="?{actionQuery}&/confirm" class="space-y-4" use:enhance={submitOnce}>
					<input type="hidden" name="paymentId" value={data.paymentId} />
					<div>
						<label for="otp" class="mb-1 block text-sm font-medium ui-muted">Code</label>
						<input id="otp" name="otp" type="text" required autocomplete="one-time-code" data-testid="otp-input"
							class="input w-full rounded-md border p-2 ui-panel ui-border" placeholder="Enter the code" />
					</div>
					<button type="submit" class="btn preset-filled-primary-500 w-full" disabled={pending} data-testid="authorise-payment">Authorise payment</button>
				</form>
				<form method="post" action="?{actionQuery}&/start" class="mt-3" use:enhance={submitOnce}>
					<input type="hidden" name="paymentId" value={data.paymentId} />
					<button type="submit" class="btn preset-tonal w-full text-sm" disabled={pending} data-testid="resend-code">Didn't get a code? Send a new one</button>
				</form>
			{:else}
				<form method="post" action="?{actionQuery}&/start" use:enhance={submitOnce}>
					<input type="hidden" name="paymentId" value={data.paymentId} />
					<button type="submit" class="btn preset-filled-primary-500 w-full" disabled={pending} data-testid="start-authorisation">Continue and send me a code</button>
				</form>
			{/if}

			<form method="post" action="?{actionQuery}&/refuse" class="mt-3" use:enhance={submitOnce}>
				<input type="hidden" name="paymentId" value={data.paymentId} />
				<button type="submit" class="btn preset-tonal w-full" disabled={pending} data-testid="decline-payment">Decline</button>
			</form>
		{/if}
	{/if}
</div>
