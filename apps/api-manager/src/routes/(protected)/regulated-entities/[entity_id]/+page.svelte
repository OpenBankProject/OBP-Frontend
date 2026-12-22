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

  const entity = $derived(data.entity);
  const can = $derived(data.permissions);
  const th = "px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted";
  const input = "rounded-lg border px-3 py-1.5 text-sm ui-card ui-text ui-border";
  const box = "mb-8 rounded-lg border p-6 shadow-sm ui-card ui-border";

  // The name typed in the add form, so ENTITY_STATUS gets a choice of four.
  let newName = $state("");
  const attributeNamed = (name: string) => data.attributes.find((a) => a.name === name);
  const status = $derived(attributeNamed(data.statusName));
  // The attributes OBP-API reads come first in the table.
  const isKey = (name: string) => data.keyAttributes.includes(name);
  const ordered = $derived([...data.attributes.filter((a) => isKey(a.name)), ...data.attributes.filter((a) => !isKey(a.name))]);
</script>

<svelte:head>
  <title>Regulated Entity - API Manager</title>
</svelte:head>

{#snippet valueInput(name: string, value: string, testid: string)}
  {#if name === data.statusName}
    <select name="value" {value} class={input} data-testid={testid}>
      {#each data.statuses as s (s)}<option value={s}>{s}</option>{/each}
    </select>
  {:else}
    <input name="value" {value} class="{input} font-mono" data-testid={testid} />
  {/if}
{/snippet}

{#snippet attributeRow(a: (typeof data.attributes)[number])}
  <tr data-testid="attribute-row-{a.regulated_entity_attribute_id}" data-state={a.is_active === false ? "inactive" : "active"}>
    <td class="px-4 py-3 font-mono ui-text">{a.name}</td>
    <td class="px-4 py-3 font-mono ui-text" data-testid="attribute-value-{a.name}">{a.value}</td>
    <td class="px-4 py-3 ui-muted">{a.attribute_type}</td>
    <td class="px-4 py-3 ui-muted">{a.is_active === false ? "No" : "Yes"}</td>
    <td class="px-4 py-3">
      <div class="flex flex-wrap items-start gap-2">
        {#if can.canUpdateAttribute}
          <details data-testid="edit-attribute-{a.regulated_entity_attribute_id}">
            <summary class="cursor-pointer text-sm underline ui-link">Edit</summary>
            <form method="POST" action="?/updateAttribute" class="mt-2 flex flex-col gap-2">
              <input type="hidden" name="attribute_id" value={a.regulated_entity_attribute_id} />
              <input type="hidden" name="name" value={a.name} />
              {@render valueInput(a.name, a.value, `edit-value-${a.regulated_entity_attribute_id}`)}
              <select name="attribute_type" value={a.attribute_type} class={input} aria-label="Type">
                {#each data.attributeTypes as t (t)}<option value={t}>{t}</option>{/each}
              </select>
              <select name="is_active" value={a.is_active === false ? "false" : "true"} class={input} aria-label="Active">
                <option value="true">Active</option><option value="false">Not active</option>
              </select>
              <button type="submit" class="rounded-lg px-3 py-1.5 text-sm font-medium preset-filled-primary-500" data-testid="save-attribute-{a.regulated_entity_attribute_id}">Save</button>
            </form>
          </details>
        {/if}
        {#if can.canDeleteAttribute}
          <form method="POST" action="?/deleteAttribute">
            <input type="hidden" name="attribute_id" value={a.regulated_entity_attribute_id} />
            <button type="submit" class="text-sm underline ui-text-error" data-testid="delete-attribute-{a.regulated_entity_attribute_id}">Delete</button>
          </form>
        {/if}
      </div>
    </td>
  </tr>
{/snippet}

<div class="container mx-auto max-w-7xl px-4 py-8" data-testid="regulated-entity-page" data-state={status ? status.value : "no-status"}>
  <div class="mb-6">
    <a href="/regulated-entities" class="text-sm underline ui-link">Regulated Entities</a>
    <h1 class="mt-1 text-3xl font-bold ui-text">{entity.entity_name}</h1>
    <div class="mt-3"><ApiExplorerEndpoints endpoints={data.endpoints} /></div>
  </div>

  {#if form?.error}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="action-error">{form.error}</div>{/if}
  {#if form?.message}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-success" role="status" data-testid="message">{form.message}</div>{/if}

  <dl class="mb-8 grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border p-6 text-sm ui-card ui-border sm:grid-cols-[14rem_1fr]" data-testid="entity-details">
    <dt class="ui-muted">Entity ID</dt><dd class="font-mono ui-text">{entity.entity_id}</dd>
    {#each data.fields as f (f.name)}
      <dt class="ui-muted">{f.label}</dt><dd class="ui-text" data-testid="entity-{f.name}">{entity[f.name] ?? "—"}</dd>
    {/each}
    {#if entity.services !== undefined && entity.services !== null}
      <dt class="ui-muted">Services</dt><dd class="font-mono text-xs ui-text">{JSON.stringify(entity.services)}</dd>
    {/if}
  </dl>

  {#if !can.canGetAttributes}
    <MissingRoleAlert roles={[data.roles.getAttributes]} message="You need this role to see this entity's attributes" />
  {:else}
    {#if data.attributesError}<div class="mb-6 rounded-lg border p-4 text-sm ui-tone-error" data-testid="attributes-error">{data.attributesError}</div>{/if}

    <!-- The attributes OBP-API reads: certificate matching and the status -->
    <section class={box} data-testid="key-attributes">
      <h2 class="mb-2 text-xl font-semibold ui-text">Certificate matching and status</h2>
      <p class="mb-4 text-sm ui-muted">
        OBP-API matches a client certificate to this entity by CERTIFICATE_SERIAL_NUMBER and CERTIFICATE_CA_NAME.
        ENTITY_STATUS is one of {data.statuses.join(", ")}. OBP-API enforces it only when its props set regulated_entities.check_status=true, and an entity with no status counts as active.
      </p>
      <dl class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[14rem_1fr]">
        {#each data.keyAttributes as name (name)}
          {@const a = attributeNamed(name)}
          <dt class="font-mono ui-muted">{name}</dt>
          <dd class="font-mono ui-text" data-testid="key-{name}">
            {#if a}{a.value}{#if a.is_active === false}<span class="font-sans ui-muted"> (not active)</span>{/if}
            {:else}<span class="font-sans ui-muted">{name === data.statusName ? "Not set, so it counts as active" : "Not set"}</span>{/if}
          </dd>
        {/each}
      </dl>
    </section>

    <h2 class="mb-3 text-xl font-semibold ui-text">Attributes</h2>
    <div class="mb-8 overflow-x-auto rounded-lg border shadow-sm ui-card ui-border">
      {#if data.attributes.length === 0}
        <div class="p-6 text-center text-sm ui-muted" data-testid="no-attributes">This entity has no attributes.</div>
      {:else}
        <table class="w-full text-sm" data-testid="attributes-table">
          <thead class="ui-card"><tr><th class={th}>Name</th><th class={th}>Value</th><th class={th}>Type</th><th class={th}>Active</th><th class={th}></th></tr></thead>
          <tbody class="divide-y ui-border">
            {#each ordered as a (a.regulated_entity_attribute_id)}
              {@render attributeRow(a)}
            {/each}
          </tbody>
        </table>
      {/if}
    </div>

    {#if can.canCreateAttribute}
      <section class={box} data-testid="add-attribute">
        <h2 class="mb-4 text-xl font-semibold ui-text">Add an attribute</h2>
        <form method="POST" action="?/addAttribute" class="flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-sm">
            <span class="ui-muted">Name</span>
            <input name="name" list="key-attribute-names" bind:value={newName} required class="{input} font-mono" data-testid="new-attribute-name" />
            <datalist id="key-attribute-names">
              {#each data.keyAttributes as name (name)}<option value={name}></option>{/each}
            </datalist>
          </label>
          <label class="flex flex-col gap-1 text-sm">
            <span class="ui-muted">Value</span>
            {@render valueInput(newName, "", "new-attribute-value")}
          </label>
          <label class="flex flex-col gap-1 text-sm">
            <span class="ui-muted">Type</span>
            <select name="attribute_type" value="STRING" class={input} data-testid="new-attribute-type">
              {#each data.attributeTypes as t (t)}<option value={t}>{t}</option>{/each}
            </select>
          </label>
          <button type="submit" class="rounded-lg px-4 py-1.5 text-sm font-medium preset-filled-primary-500" data-testid="add-attribute-submit">Add</button>
        </form>
      </section>
    {:else}
      <MissingRoleAlert roles={[data.roles.createAttribute]} message="You need this role to add an attribute" />
    {/if}
  {/if}

  {#if can.canDelete}
    <section class={box} data-testid="delete-entity">
      <h2 class="mb-2 text-xl font-semibold ui-text">Delete the entity</h2>
      <form method="POST" action="?/remove"><button type="submit" class="rounded-lg px-4 py-2 text-sm font-medium preset-filled-error-500" data-testid="delete-entity-submit">Delete</button></form>
    </section>
  {/if}
</div>
