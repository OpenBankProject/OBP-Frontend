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
	import type { PageData, ActionData } from './$types';
	import { enhance } from '$app/forms';
	import { Eye, EyeOff } from '@lucide/svelte';
	import PasswordPolicyFeedback from '$lib/components/PasswordPolicyFeedback.svelte';
	import { isPasswordAcceptable, passwordRulesAttribute } from '@obp/shared/obp';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let newPassword = $state('');
	let confirmPassword = $state('');
	let showPassword = $state(false);
	// A reset link works once: while the form is being sent, a second click must not send it again.
	let submitting = $state(false);
	let passwordVisibilityType = $derived.by(() => (showPassword ? 'text' : 'password'));

	function togglePasswordVisibility() {
		showPassword = !showPassword;
	}

	function checkPasswordsMatching() {
		if (newPassword !== confirmPassword) {
			return false;
		}
		return true;
	}

	let isPasswordValid = $derived(isPasswordAcceptable(newPassword, data.passwordPolicies));
	let passwordRules = $derived(passwordRulesAttribute(data.passwordPolicies));
	let arePasswordsMatching = $derived(checkPasswordsMatching());

	let canSubmit = $derived(
		isPasswordValid && arePasswordsMatching && newPassword.length > 0 && confirmPassword.length > 0
	);
</script>

<div
	class="card ui-card ui-border backdrop-blur-3xl mx-auto my-10 md:px-15 flex flex-col divide-y border-[1px] shadow-lg max-w-[90%] lg:max-w-2xl"
>
	<header class="py-4">
		<h1 class="h4 text-center">Reset Your Password</h1>
		<p class="text-center text-sm mt-2 ui-muted">Enter your new password below</p>
	</header>
	<article class="space-y-4 p-4">
		<form
			class="mx-auto w-full max-w-md space-y-6"
			method="POST"
			use:enhance={() => {
				submitting = true;
				return async ({ update }) => {
					await update({ reset: false });
					submitting = false;
				};
			}}
		>
			{#if form?.message}
				<div class="rounded-lg border p-4 text-center ui-tone-error" data-testid="reset-password-error">
					<p class="font-semibold ui-text-error">{form.message}</p>
				</div>
			{/if}

			<label class="label">
				<span class="label-text text-left">New Password</span>
				<div class="relative">
					<input
						type={passwordVisibilityType}
						class="input pr-10"
						name="new_password"
						autocomplete="new-password"
						passwordrules={passwordRules || undefined}
						bind:value={newPassword}
						placeholder="Enter New Password"
						required
					/>
					<button
						type="button"
						class="absolute top-1/2 right-3 -translate-y-1/2 ui-muted"
						onclick={togglePasswordVisibility}
					>
						{#if showPassword}
							<EyeOff class="h-5 w-5" />
						{:else}
							<Eye class="h-5 w-5" />
						{/if}
					</button>
				</div>

				<PasswordPolicyFeedback password={newPassword} policies={data.passwordPolicies} />
			</label>

			<label class="label">
				<span class="label-text text-left">Confirm New Password</span>
				<div class="relative">
					<input
						type={passwordVisibilityType}
						class="input pr-10"
						name="confirm_password"
						autocomplete="new-password"
						passwordrules={passwordRules || undefined}
						bind:value={confirmPassword}
						placeholder="Confirm New Password"
						required
					/>
					<button
						type="button"
						class="absolute top-1/2 right-3 -translate-y-1/2 ui-muted"
						onclick={togglePasswordVisibility}
					>
						{#if showPassword}
							<EyeOff class="h-5 w-5" />
						{:else}
							<Eye class="h-5 w-5" />
						{/if}
					</button>
				</div>

				{#if newPassword.length > 0 && confirmPassword.length > 0 && !arePasswordsMatching}
					<p class="text-xs mt-2 ui-text-error">Passwords do not match!</p>
				{/if}

				{#if arePasswordsMatching && confirmPassword.length > 0 && isPasswordValid}
					<p class="text-xs mt-2 ui-text-success">Passwords match</p>
				{/if}
			</label>

			<hr class="hr" />

			<button
				type="submit"
				disabled={!canSubmit || submitting}
				class="btn preset-filled-primary-500 mt-5 w-full disabled:cursor-not-allowed disabled:opacity-50"
				aria-label="Reset Password"
				data-testid="submit-reset-password"
			>
				{#if submitting}
					Resetting Password…
				{:else if !isPasswordValid}
					Password Must Meet Requirements
				{:else if !arePasswordsMatching}
					Passwords Must Match
				{:else}
					Reset Password
				{/if}
			</button>

			<div class="text-center mt-4">
				<a href="/login" class="text-sm ui-text-brand">
					Back to Login
				</a>
			</div>
		</form>
	</article>
</div>
