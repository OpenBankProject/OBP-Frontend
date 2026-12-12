<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script lang="ts">
  // The Gatey limits of one consumer: how much it may use Gatey, the OBP AI Gateway. Add, edit and delete them here.
  // OBP-API holds them; Gatey reads them on every request, so a change applies to the consumer's next request.
  import MissingRoleAlert from "$lib/components/MissingRoleAlert.svelte";
  import { currentBank } from "$lib/stores/currentBank.svelte";
  import { SYSTEM_SPACE } from "$lib/utils/systemSpace";
  import { extractErrorFromResponse, formatErrorForDisplay, logErrorDetails } from "$lib/utils/errorHandler";
  import { trackedFetch } from "$lib/utils/trackedFetch";
  import {
    GATEY_LIMITS_API_VERSION,
    GATEY_LIMIT_ROLES,
    GATEY_LIMIT_UNITS,
    describeLimitValue,
    emptyGateyLimitForm,
    gateyLimitBody,
    gateyLimitToForm,
    type GateyLimit,
    type GateyLimitForm,
  } from "$lib/utils/gateyLimits";

  let { consumerId }: { consumerId: string } = $props();

  let limits = $state<GateyLimit[]>([]);
  let isLoading = $state(true);
  let loadError = $state("");
  let missingRole = $state<string | null>(null);

  // The form: closed, adding a new limit, or editing the limit with this id.
  let editingLimitId = $state<string | null>(null);
  let formOpen = $state(false);
  let form = $state<GateyLimitForm>(emptyGateyLimitForm());
  let formError = $state("");
  let isSaving = $state(false);
  let deletingLimitId = $state<string | null>(null);

  let limitsUrl = $derived(`/proxy/obp/${GATEY_LIMITS_API_VERSION}/management/consumers/${encodeURIComponent(consumerId)}/gatey-limits`);

  async function load() {
    loadError = "";
    const url = limitsUrl;
    try {
      const response = await trackedFetch(url);
      if (!response.ok) {
        const errorDetails = await extractErrorFromResponse(response, "Failed to load Gatey limits");
        logErrorDetails("Consumer Gatey limits", errorDetails);
        if (response.status === 403) missingRole = GATEY_LIMIT_ROLES.get;
        loadError = formatErrorForDisplay(errorDetails);
        return;
      }
      const body = await response.json();
      // A later consumer may have been opened while this one loaded: keep only the answer for the current one.
      if (url === limitsUrl) limits = body.gatey_limits ?? [];
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Failed to load Gatey limits";
    } finally {
      isLoading = false;
    }
  }

  // Load again whenever the page moves to another consumer, which SvelteKit does without a new component,
  // and close any open form, so nothing of the previous consumer is shown or saved.
  $effect(() => {
    void consumerId;
    limits = [];
    isLoading = true;
    missingRole = null;
    formOpen = false;
    editingLimitId = null;
    load();
  });

  function openNew() {
    editingLimitId = null;
    form = emptyGateyLimitForm();
    formError = "";
    formOpen = true;
  }

  function openEdit(limit: GateyLimit) {
    editingLimitId = limit.gatey_limit_id;
    form = gateyLimitToForm(limit);
    formError = "";
    formOpen = true;
  }

  function closeForm() {
    formOpen = false;
    editingLimitId = null;
    formError = "";
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    formError = "";
    let body;
    try {
      body = gateyLimitBody(form);
    } catch (err) {
      formError = err instanceof Error ? err.message : String(err);
      return;
    }
    const isNew = editingLimitId === null;
    isSaving = true;
    try {
      const response = await trackedFetch(isNew ? limitsUrl : `${limitsUrl}/${encodeURIComponent(editingLimitId as string)}`, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const errorDetails = await extractErrorFromResponse(response, "Failed to save the Gatey limit");
        logErrorDetails("Save Gatey limit", errorDetails);
        if (response.status === 403) missingRole = isNew ? GATEY_LIMIT_ROLES.create : GATEY_LIMIT_ROLES.update;
        formError = formatErrorForDisplay(errorDetails);
        return;
      }
      closeForm();
      await load();
    } catch (err) {
      formError = err instanceof Error ? err.message : "Failed to save the Gatey limit";
    } finally {
      isSaving = false;
    }
  }

  async function remove(limit: GateyLimit) {
    deletingLimitId = limit.gatey_limit_id;
    loadError = "";
    try {
      const response = await trackedFetch(`${limitsUrl}/${encodeURIComponent(limit.gatey_limit_id)}`, { method: "DELETE" });
      if (!response.ok) {
        const errorDetails = await extractErrorFromResponse(response, "Failed to delete the Gatey limit");
        logErrorDetails("Delete Gatey limit", errorDetails);
        if (response.status === 403) missingRole = GATEY_LIMIT_ROLES.delete;
        loadError = formatErrorForDisplay(errorDetails);
        return;
      }
      await load();
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Failed to delete the Gatey limit";
    } finally {
      deletingLimitId = null;
    }
  }

  function formatDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function appliesTo(limit: GateyLimit): string {
    const bank = limit.bank_id === null ? "every request" : limit.bank_id === SYSTEM_SPACE ? "requests that name no bank" : `bank ${limit.bank_id}`;
    const user = limit.user_id === null ? "" : `, User ${limit.user_id}`;
    const models = limit.model_group === null ? "every model" : `models starting ${limit.model_group}`;
    return `${bank}${user}, ${models}`;
  }

  const inputClass = "w-full rounded-lg border px-3 py-2 text-sm focus:ring-2 ui-card ui-text ui-border";
  const labelClass = "block text-sm font-medium mb-1 ui-text";
</script>

<div class="mb-8 rounded-lg border p-6 shadow-sm ui-card ui-border" data-testid="consumer-gatey-limits">
  <div class="mb-4 flex items-center justify-between">
    <h2 class="text-lg font-semibold ui-text">Gatey Limits</h2>
    {#if !formOpen}
      <button
        type="button"
        onclick={openNew}
        class="rounded-lg px-4 py-2 text-sm font-medium preset-filled-primary-500"
        data-testid="gatey-limit-add"
      >
        Add Gatey Limit
      </button>
    {/if}
  </div>

  <p class="mb-4 text-sm ui-muted">
    How much this consumer may use Gatey, the OBP AI Gateway. Gatey reads these limits on every request, so a change applies to the next one. Every limit that applies must be kept. The consumer also needs the Role <code>CanUseGatey</code>: as a Scope here, or as an Entitlement of the User behind a call.
  </p>

  {#if missingRole}
    <div class="mb-4">
      <MissingRoleAlert roles={[missingRole]} message={`You need the ${missingRole} role for this`} />
    </div>
  {/if}

  {#if formOpen}
    <form class="mb-6 space-y-4 rounded-lg border p-4 ui-tone-info" onsubmit={save} data-testid="gatey-limit-form" data-state={editingLimitId ? "editing" : "adding"}>
      <h3 class="text-sm font-medium ui-link">{editingLimitId ? "Edit Gatey Limit" : "New Gatey Limit"}</h3>

      <div class="grid gap-4 md:grid-cols-2">
        <div>
          <label for="gatey-limit-unit" class={labelClass}>Unit</label>
          <select id="gatey-limit-unit" name="unit" bind:value={form.unit} class={inputClass} data-testid="gatey-limit-unit">
            {#each GATEY_LIMIT_UNITS as unit (unit)}
              <option value={unit}>{unit === "tokens" ? "Tokens (input, cache and output together)" : "Cost (minor units of the bank's currency, such as cents)"}</option>
            {/each}
          </select>
          {#if form.unit === "cost"}
            <p class="mt-1 text-xs ui-muted">Gatey does not count cost yet, so it refuses a call that a cost limit applies to.</p>
          {/if}
        </div>
        <div>
          <label for="gatey-limit-bank" class={labelClass}>Bank</label>
          <input id="gatey-limit-bank" name="bank_id" list="gatey-limit-banks" bind:value={form.bank_id} placeholder="Empty for every request" class={inputClass} data-testid="gatey-limit-bank" />
          <datalist id="gatey-limit-banks">
            <option value={SYSTEM_SPACE}>Requests that name no bank</option>
            {#each currentBank.banks as bank (bank.bank_id)}
              <option value={bank.bank_id}>{bank.short_name ?? bank.bank_id}</option>
            {/each}
          </datalist>
          <p class="mt-1 text-xs ui-muted"><code>{SYSTEM_SPACE}</code> for requests that name no bank, a bank id for requests about that bank, or empty for every request.</p>
        </div>
        <div>
          <label for="gatey-limit-user" class={labelClass}>User id</label>
          <input id="gatey-limit-user" name="user_id" bind:value={form.user_id} placeholder="Empty for every User and the app itself" class={inputClass} data-testid="gatey-limit-user" />
        </div>
        <div>
          <label for="gatey-limit-model-group" class={labelClass}>Model group</label>
          <input id="gatey-limit-model-group" name="model_group" bind:value={form.model_group} placeholder="Empty for every model, or e.g. claude-haiku" class={inputClass} data-testid="gatey-limit-model-group" />
          <p class="mt-1 text-xs ui-muted">The limit applies to the models whose id starts with this.</p>
        </div>
      </div>

      <div class="grid gap-4 md:grid-cols-5">
        <div>
          <label for="gatey-limit-per-minute" class={labelClass}>Per minute</label>
          <input id="gatey-limit-per-minute" name="per_minute" inputmode="numeric" bind:value={form.per_minute} placeholder="No limit" class={inputClass} data-testid="gatey-limit-per-minute" />
        </div>
        <div>
          <label for="gatey-limit-per-hour" class={labelClass}>Per hour</label>
          <input id="gatey-limit-per-hour" name="per_hour" inputmode="numeric" bind:value={form.per_hour} placeholder="No limit" class={inputClass} data-testid="gatey-limit-per-hour" />
        </div>
        <div>
          <label for="gatey-limit-per-day" class={labelClass}>Per day</label>
          <input id="gatey-limit-per-day" name="per_day" inputmode="numeric" bind:value={form.per_day} placeholder="No limit" class={inputClass} data-testid="gatey-limit-per-day" />
        </div>
        <div>
          <label for="gatey-limit-per-month" class={labelClass}>Per month</label>
          <input id="gatey-limit-per-month" name="per_month" inputmode="numeric" bind:value={form.per_month} placeholder="No limit" class={inputClass} data-testid="gatey-limit-per-month" />
        </div>
        <div>
          <label for="gatey-limit-streams" class={labelClass}>Streams at once</label>
          <input id="gatey-limit-streams" name="max_concurrent_streams" inputmode="numeric" bind:value={form.max_concurrent_streams} placeholder="No limit" class={inputClass} data-testid="gatey-limit-streams" />
        </div>
      </div>
      <p class="text-xs ui-muted">Leave a value empty for no limit. 0 allows nothing. Periods are calendar periods in UTC.</p>

      <div class="grid gap-4 md:grid-cols-2">
        <div>
          <label for="gatey-limit-from" class={labelClass}>From</label>
          <input id="gatey-limit-from" name="from_date" type="date" bind:value={form.from_date} class={inputClass} data-testid="gatey-limit-from" />
        </div>
        <div>
          <label for="gatey-limit-to" class={labelClass}>To</label>
          <input id="gatey-limit-to" name="to_date" type="date" bind:value={form.to_date} class={inputClass} data-testid="gatey-limit-to" />
        </div>
      </div>

      {#if formError}
        <p class="text-sm ui-text-error" data-testid="gatey-limit-form-error">{formError}</p>
      {/if}

      <div class="flex gap-3">
        <button type="submit" disabled={isSaving} class="rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 preset-filled-primary-500" data-testid="gatey-limit-save">
          {isSaving ? "Saving..." : editingLimitId ? "Save" : "Add"}
        </button>
        <button type="button" onclick={closeForm} class="rounded-lg border px-4 py-2 text-sm font-medium ui-border ui-text" data-testid="gatey-limit-cancel">Cancel</button>
      </div>
    </form>
  {/if}

  {#if isLoading}
    <p class="text-sm ui-muted">Loading Gatey limits...</p>
  {:else if loadError}
    <p class="text-sm ui-text-error" data-testid="consumer-gatey-limits-error">{loadError}</p>
  {:else if limits.length === 0}
    <p class="text-sm ui-muted" data-testid="consumer-gatey-limits-empty">No Gatey limits. With CanUseGatey and no limit, this consumer's use of Gatey has no cap.</p>
  {:else}
    <div class="overflow-x-auto">
      <table class="min-w-full divide-y text-sm ui-border">
        <thead class="ui-card">
          <tr>
            <th class="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted">Applies to</th>
            <th class="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted">Unit</th>
            <th class="px-3 py-3 text-right text-xs font-medium uppercase tracking-wider ui-muted">Minute</th>
            <th class="px-3 py-3 text-right text-xs font-medium uppercase tracking-wider ui-muted">Hour</th>
            <th class="px-3 py-3 text-right text-xs font-medium uppercase tracking-wider ui-muted">Day</th>
            <th class="px-3 py-3 text-right text-xs font-medium uppercase tracking-wider ui-muted">Month</th>
            <th class="px-3 py-3 text-right text-xs font-medium uppercase tracking-wider ui-muted">Streams</th>
            <th class="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider ui-muted">Dates</th>
            <th class="px-3 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y ui-border">
          {#each limits as limit (limit.gatey_limit_id)}
            <tr data-testid="gatey-limit-{limit.gatey_limit_id}" data-unit={limit.unit}>
              <td class="px-3 py-3 ui-text">{appliesTo(limit)}</td>
              <td class="px-3 py-3 ui-text">{limit.unit}</td>
              <td class="px-3 py-3 text-right font-mono ui-text">{describeLimitValue(limit.per_minute)}</td>
              <td class="px-3 py-3 text-right font-mono ui-text">{describeLimitValue(limit.per_hour)}</td>
              <td class="px-3 py-3 text-right font-mono ui-text">{describeLimitValue(limit.per_day)}</td>
              <td class="px-3 py-3 text-right font-mono ui-text">{describeLimitValue(limit.per_month)}</td>
              <td class="px-3 py-3 text-right font-mono ui-text">{describeLimitValue(limit.max_concurrent_streams)}</td>
              <td class="whitespace-nowrap px-3 py-3 ui-muted">{formatDate(limit.from_date)} – {formatDate(limit.to_date)}</td>
              <td class="whitespace-nowrap px-3 py-3 text-right">
                <button type="button" onclick={() => openEdit(limit)} class="mr-3 text-sm hover:underline ui-link" data-testid="gatey-limit-edit-{limit.gatey_limit_id}">Edit</button>
                <button
                  type="button"
                  onclick={() => remove(limit)}
                  disabled={deletingLimitId === limit.gatey_limit_id}
                  class="text-sm hover:underline disabled:opacity-50 ui-text-error"
                  data-testid="gatey-limit-delete-{limit.gatey_limit_id}"
                >
                  {deletingLimitId === limit.gatey_limit_id ? "Deleting..." : "Delete"}
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
