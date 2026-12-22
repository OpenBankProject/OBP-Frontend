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

  const th = "px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted";
  const input = "rounded-lg border px-3 py-1.5 text-sm ui-card ui-text ui-border";
</script>

<svelte:head>
  <title>Regulated Entities - API Manager</title>
</svelte:head>

<div class="container mx-auto max-w-7xl px-4 py-8" data-testid="regulated-entities-page">
  <div class="mb-6">
    <h1 class="text-3xl font-bold ui-text">Regulated Entities</h1>
    <p class="mt-2 text-sm ui-muted">
      The register of licensed participants. OBP-API matches a client certificate to an entity by its CERTIFICATE_SERIAL_NUMBER and CERTIFICATE_CA_NAME attributes.
      It refuses an entity whose ENTITY_STATUS attribute is not active only when its props set regulated_entities.check_status=true; an entity with no status counts as active.
    </p>
    <div class="mt-3"><ApiExplorerEndpoints endpoints={data.endpoints} /></div>
  </div>

  {#if form?.error}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="action-error">{form.error}</div>{/if}
  {#if data.loadError}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="load-error">{data.loadError}</div>{/if}

  <div class="mb-8 overflow-x-auto rounded-lg border shadow-sm ui-card ui-border">
    {#if data.entities.length === 0}
      <div class="p-8 text-center text-sm ui-muted" data-testid="empty">The register has no entities yet.</div>
    {:else}
      <table class="w-full text-sm" data-testid="regulated-entities-table">
        <thead class="ui-card"><tr><th class={th}>Name</th><th class={th}>Code</th><th class={th}>Type</th><th class={th}>Country</th></tr></thead>
        <tbody class="divide-y ui-border">
          {#each data.entities as e (e.entity_id)}
            <tr data-testid="entity-row-{e.entity_id}">
              <td class="px-4 py-3"><a class="underline ui-link" href="/regulated-entities/{encodeURIComponent(e.entity_id)}" data-testid="entity-link-{e.entity_id}">{e.entity_name}</a></td>
              <td class="px-4 py-3 font-mono ui-muted">{e.entity_code}</td>
              <td class="px-4 py-3 ui-muted">{e.entity_type}</td>
              <td class="px-4 py-3 ui-muted">{e.entity_country}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>

  <!-- The create form, only for a user OBP-API would let create an entity -->
  {#if data.canCreate}
    <section class="rounded-lg border p-6 shadow-sm ui-card ui-border" data-testid="create-entity">
      <h2 class="mb-4 text-xl font-semibold ui-text">Add an entity</h2>
      <form method="POST" action="?/create" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {#each data.fields as f (f.name)}
          <label class="flex flex-col gap-1 text-sm">
            <span class="ui-muted">{f.label}{f.required ? "" : " (optional)"}</span>
            <input name={f.name} required={f.required} class={input} data-testid="field-{f.name}" />
          </label>
        {/each}
        <label class="flex flex-col gap-1 text-sm sm:col-span-2">
          <span class="ui-muted">Services, as JSON (optional)</span>
          <textarea name="services" rows="3" class="{input} font-mono" data-testid="field-services"></textarea>
        </label>
        <div class="sm:col-span-2">
          <button type="submit" class="rounded-lg px-4 py-2 text-sm font-medium preset-filled-primary-500" data-testid="create-entity-submit">Add the entity</button>
        </div>
      </form>
    </section>
  {:else}
    <MissingRoleAlert roles={[data.createRole]} message="You need this role to add an entity to the register" />
  {/if}
</div>
