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

  let { data } = $props();

  const th = "px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted";
  const when = (v: string | null) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }) : "—");

  // Builds a link to this list with the current filters and another offset.
  function pageHref(offset: number): string {
    const query = new URLSearchParams();
    if (data.filters.consumerId) query.set("consumer_id", data.filters.consumerId);
    if (data.filters.status) query.set("status", data.filters.status);
    if (offset > 0) query.set("offset", String(offset));
    const text = query.toString();
    return text ? `/consents?${text}` : "/consents";
  }
</script>

<svelte:head>
  <title>Consents - API Manager</title>
</svelte:head>

<div class="container mx-auto max-w-7xl px-4 py-8" data-testid="consents-page">
  <div class="mb-6">
    <h1 class="text-3xl font-bold ui-text">Consents</h1>
    <div class="mt-3"><ApiExplorerEndpoints endpoints={data.endpoints} /></div>
  </div>

  {#if !data.hasRole}
    <MissingRoleAlert roles={["CanGetConsentsAtAnyBank"]} message="You need this role to see the consents of every participant" />
  {:else}
    <!-- A plain GET form, so the filters live in the URL -->
    <form method="GET" action="/consents" class="mb-4 flex flex-wrap items-end gap-3 text-sm" data-testid="consent-filters">
      <label class="flex flex-col gap-1">
        <span class="ui-muted">Consumer ID</span>
        <input name="consumer_id" value={data.filters.consumerId} class="rounded-lg border px-3 py-1.5 font-mono text-sm ui-card ui-text ui-border" data-testid="consumer-id-filter" />
      </label>
      <label class="flex flex-col gap-1">
        <span class="ui-muted">Status</span>
        <select name="status" value={data.filters.status} class="rounded-lg border px-3 py-1.5 text-sm ui-card ui-text ui-border" data-testid="status-filter">
          <option value="">Any</option>
          {#each data.statuses as s (s)}<option value={s}>{s}</option>{/each}
        </select>
      </label>
      <button type="submit" class="rounded-lg px-4 py-1.5 text-sm font-medium preset-filled-primary-500" data-testid="apply-filters">Show</button>
    </form>

    {#if data.loadError}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="load-error">{data.loadError}</div>{/if}

    <div class="overflow-x-auto rounded-lg border shadow-sm ui-card ui-border">
      {#if data.consents.length === 0}
        <div class="p-8 text-center text-sm ui-muted" data-testid="empty">No consents match these filters.</div>
      {:else}
        <table class="w-full text-sm" data-testid="consents-table">
          <thead class="ui-card"><tr><th class={th}>Consent</th><th class={th}>Status</th><th class={th}>Consumer</th><th class={th}>User</th><th class={th}>Last action</th><th class={th}>Last used</th></tr></thead>
          <tbody class="divide-y ui-border">
            {#each data.consents as c, i (c.consent_reference_id || i)}
              <tr data-testid="consent-row-{c.consent_reference_id || i}">
                <td class="px-4 py-3 font-mono">
                  {#if c.bank_id && c.consent_reference_id}
                    <a class="underline ui-link" href="/consents/{encodeURIComponent(c.bank_id)}/{encodeURIComponent(c.consent_reference_id)}" data-testid="consent-link-{c.consent_reference_id}">{c.consent_reference_id}</a>
                  {:else}
                    <span class="ui-muted">{c.consent_reference_id || "—"}</span>
                    <div class="text-xs font-sans ui-muted">It gives access to no account, so it has no bank to open it at.</div>
                  {/if}
                </td>
                <td class="px-4 py-3 ui-muted">{c.status}</td>
                <td class="px-4 py-3 font-mono"><a class="underline ui-link" href="/consents?consumer_id={encodeURIComponent(c.consumer_id)}">{c.consumer_id}</a></td>
                <td class="px-4 py-3 font-mono"><a class="underline ui-link" href="/users/{encodeURIComponent(c.created_by_user_id)}">{c.created_by_user_id}</a></td>
                <td class="px-4 py-3 ui-muted">{when(c.last_action_date)}</td>
                <td class="px-4 py-3 ui-muted">{when(c.last_usage_date)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>

    <div class="mt-4 flex gap-2 text-sm">
      {#if data.filters.offset > 0}
        <a href={pageHref(Math.max(0, data.filters.offset - data.pageSize))} class="rounded-lg border px-3 py-1.5 ui-card ui-hover ui-border" data-testid="previous-page">Previous</a>
      {/if}
      {#if data.consents.length === data.pageSize}
        <a href={pageHref(data.filters.offset + data.pageSize)} class="rounded-lg border px-3 py-1.5 ui-card ui-hover ui-border" data-testid="next-page">Next</a>
      {/if}
    </div>
  {/if}
</div>
