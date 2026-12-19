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
  import MissingRoleAlert from "$lib/components/MissingRoleAlert.svelte";
  import ApiExplorerEndpoints from "$lib/components/ApiExplorerEndpoints.svelte";

  let { data, form } = $props();

  const consent = $derived(data.consent);
  const th = "px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted";
  const when = (v: string | null) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }) : "—");
  const revocable = $derived(consent.status !== "REVOKED" && consent.status !== "revokedByPsu");
</script>

<svelte:head>
  <title>Consent - API Manager</title>
</svelte:head>

<div class="container mx-auto max-w-7xl px-4 py-8" data-testid="consent-page" data-state={consent.status}>
  <div class="mb-6">
    <a href="/consents" class="text-sm underline ui-link">Consents</a>
    <h1 class="mt-1 text-3xl font-bold ui-text">Consent <span class="font-mono text-xl">{consent.consent_reference_id}</span></h1>
    <div class="mt-3"><ApiExplorerEndpoints endpoints={data.endpoints} /></div>
  </div>

  {#if form?.error}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="action-error">{form.error}</div>{/if}
  {#if form?.message}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-success" role="status" data-testid="message">{form.message}</div>{/if}

  <dl class="mb-8 grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border p-6 text-sm ui-card ui-border sm:grid-cols-[12rem_1fr]" data-testid="consent-details">
    <dt class="ui-muted">Status</dt><dd class="ui-text" data-testid="consent-status">{consent.status}</dd>
    <dt class="ui-muted">Consumer ID</dt>
    <dd class="font-mono"><a class="underline ui-link" href="/consents?consumer_id={encodeURIComponent(consent.consumer_id)}" data-testid="consent-consumer">{consent.consumer_id}</a></dd>
    <dt class="ui-muted">User ID</dt>
    <dd class="font-mono"><a class="underline ui-link" href="/users/{encodeURIComponent(consent.created_by_user_id)}" data-testid="consent-user">{consent.created_by_user_id}</a></dd>
    <dt class="ui-muted">Bank</dt><dd class="font-mono ui-text">{data.bankId}</dd>
    <dt class="ui-muted">Standard</dt><dd class="ui-text">{consent.api_standard ?? "—"}</dd>
    <dt class="ui-muted">Valid from</dt><dd class="ui-text" data-testid="consent-valid-from">{when(consent.valid_from)}</dd>
    <dt class="ui-muted">Expires</dt><dd class="ui-text" data-testid="consent-expires">{when(consent.expires)}</dd>
    <dt class="ui-muted">Last action</dt><dd class="ui-text">{when(consent.last_action_date)}</dd>
    <dt class="ui-muted">Last used</dt><dd class="ui-text">{when(consent.last_usage_date)}</dd>
  </dl>

  <h2 class="mb-3 text-xl font-semibold ui-text">Accounts it gives access to</h2>
  <div class="mb-8 overflow-x-auto rounded-lg border shadow-sm ui-card ui-border">
    {#if consent.accounts.length === 0}
      <div class="p-6 text-center text-sm ui-muted" data-testid="no-accounts">This consent gives access to no account.</div>
    {:else}
      <table class="w-full text-sm" data-testid="consent-accounts">
        <thead class="ui-card"><tr><th class={th}>Bank</th><th class={th}>Account</th><th class={th}>View</th></tr></thead>
        <tbody class="divide-y ui-border">
          {#each consent.accounts as a, i (i)}
            <tr data-testid="account-row-{i}">
              <td class="px-4 py-3 font-mono ui-muted">{a.bank_id}</td>
              <td class="px-4 py-3 font-mono ui-text">{a.account_id}</td>
              <td class="px-4 py-3 font-mono ui-muted">{a.view_id}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>

  {#if consent.roles.length > 0}
    <h2 class="mb-3 text-xl font-semibold ui-text">Roles it grants</h2>
    <ul class="mb-8 space-y-1 text-sm" data-testid="consent-roles">
      {#each consent.roles as r, i (i)}
        <li class="font-mono ui-text">{r.role_name}{#if r.bank_id}<span class="ui-muted"> at {r.bank_id}</span>{/if}</li>
      {/each}
    </ul>
  {/if}

  {#if revocable}
    {#if data.canRevoke}
      <form method="POST" action="?/revoke">
        <button type="submit" class="rounded-lg px-4 py-2 text-sm font-medium preset-filled-error-500" data-testid="revoke-consent">Revoke consent</button>
      </form>
    {:else}
      <MissingRoleAlert roles={[data.revokeRole]} bankId={data.bankId} message="You need this role at {data.bankId} to revoke this consent" />
    {/if}
  {/if}
</div>
