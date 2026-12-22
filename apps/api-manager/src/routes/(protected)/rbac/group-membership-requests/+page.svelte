<!--
  Copyright (C) 2026 TESOBE GmbH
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
  import { enhance } from "$app/forms";
  import { Check, X } from "@lucide/svelte";
  import { getRoleRequests, missingRolesOf } from "@obp/shared/roles";
  import MissingRoleAlert from "$lib/components/MissingRoleAlert.svelte";

  let { data, form } = $props();

  // OBP-API shows only the requests for Groups at the banks where you hold this Role (SYS for system level Groups).
  const ADD_ROLE = "CanAddUserToGroupAtOneBank";
  const addBanks = $derived([
    ...new Set(
      (data.userEntitlements ?? []).filter((e) => e.role_name === ADD_ROLE && e.bank_id).map((e) => e.bank_id),
    ),
  ]);
  const loadMissing = $derived(missingRolesOf(data.error));
  // The bank chosen in the API Manager: the second widget asks for the Role there, unless it is already held there.
  const roleRequests = getRoleRequests();
  const chosenBankId = $derived(roleRequests.currentBankId());

  const tabs = [
    { key: "waiting", label: "Waiting" },
    { key: "approved", label: "Approved" },
    { key: "rejected", label: "Rejected" },
  ];

  function when(iso: string): string {
    return new Date(iso).toLocaleString();
  }
</script>

<svelte:head>
  <title>Group Membership Requests - API Manager II</title>
</svelte:head>

<div class="container mx-auto max-w-7xl px-4 py-8">
  <div class="panel">
    <div class="panel-header">
      <h1 class="panel-title">Group Membership Requests</h1>
      <p class="panel-subtitle">
        People who asked to join a Group. Approving a request adds the person to the Group, and they get all of its Roles. You see the requests for the Groups you may add users to.
      </p>
    </div>

    <div class="panel-content">
      <nav class="tabs" aria-label="Which requests">
        {#each tabs as tab (tab.key)}
          <a
            href="?status={tab.key}"
            class="tab"
            data-testid="group-request-tab-{tab.key}"
            data-state={data.shown === tab.key ? "active" : "inactive"}
            aria-current={data.shown === tab.key ? "page" : undefined}>{tab.label}</a
          >
        {/each}
      </nav>

      {#if form?.success}<p class="message success" role="status" data-testid="group-request-success">{form.success}</p>{/if}
      {#if form?.error}<p class="message error" role="alert" data-testid="group-request-error">{form.error}</p>{/if}
      {#if data.error}<p class="message error" role="alert" data-testid="group-request-load-error">{data.error}</p>{/if}
      {#if loadMissing}<div class="role-help"><MissingRoleAlert roles={loadMissing.roles} bankId={loadMissing.bankId} /></div>{/if}
      <details class="role-help" data-testid="group-request-role-help" open={!data.error && data.requests.length === 0}>
        <summary>Not seeing a request?</summary>
        <p>
          You see the requests for Groups at the banks where you hold <code>{ADD_ROLE}</code>:
          {#if addBanks.length}{#each addBanks as bankId, i (bankId)}{i ? ", " : ""}<code>{bankId}</code>{/each}.{:else}none yet.{/if}
          For a Group at another bank, ask for the Role at that bank. For a system level Group, ask for it at SYS.
        </p>
        {#if !addBanks.includes("SYS")}<MissingRoleAlert roles={[ADD_ROLE]} bankId="SYS" />{/if}
        {#if !chosenBankId || !addBanks.includes(chosenBankId)}<MissingRoleAlert roles={[ADD_ROLE]} />{/if}
      </details>

      {#if !data.error && data.requests.length === 0}
        <p class="empty" data-testid="group-request-empty">
          {#if data.shown === "waiting"}No requests are waiting for an answer.{:else}No {data.shown} requests.{/if}
        </p>
      {:else if data.requests.length > 0}
        <div class="overflow-x-auto">
          <table class="requests" data-testid="group-requests-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Group</th>
                <th>Where</th>
                <th>Why</th>
                <th>Asked</th>
                <th>{data.shown === "waiting" ? "Answer" : "Answer given"}</th>
              </tr>
            </thead>
            <tbody>
              {#each data.requests as request (request.group_membership_request_id)}
                <tr data-testid="group-request-{request.group_membership_request_id}" data-state={request.status}>
                  <td><a class="link" href="/users/{request.user_id}">{request.username}</a></td>
                  <td><a class="link" href="/rbac/groups/{request.group_id}">{request.group_name}</a></td>
                  <td>{#if request.bank_id}<code>{request.bank_id}</code>{:else}System level{/if}</td>
                  <td>{request.business_justification}</td>
                  <td>{when(request.created)}</td>
                  <td>
                    {#if request.status === "INITIATED"}
                      <form method="POST" use:enhance class="answer">
                        <input type="hidden" name="group_membership_request_id" value={request.group_membership_request_id} />
                        <input type="hidden" name="username" value={request.username} />
                        <input type="hidden" name="group_name" value={request.group_name} />
                        <input
                          class="comment"
                          name="comment"
                          placeholder="Comment (needed to reject)"
                          aria-label="Comment for {request.username}"
                          data-testid="group-request-comment-{request.group_membership_request_id}"
                        />
                        <button class="btn-approve" formaction="?/approve" data-testid="group-request-approve-{request.group_membership_request_id}">
                          <Check size={14} /> Approve
                        </button>
                        <button class="btn-reject" formaction="?/reject" data-testid="group-request-reject-{request.group_membership_request_id}">
                          <X size={14} /> Reject
                        </button>
                      </form>
                    {:else}
                      {request.status === "APPROVED" ? "Approved" : "Rejected"} on {when(request.updated)}{#if request.checker_comment}: {request.checker_comment}{/if}
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .role-help {
    margin: 1rem 0;
  }
  .role-help summary {
    cursor: pointer;
  }
  .role-help p {
    margin: 0.5rem 0;
  }
  .panel {
    background: var(--ui-card);
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    overflow: hidden;
  }
  .panel-header {
    padding: 1.5rem;
    border-bottom: 1px solid var(--ui-border);
  }
  .panel-title {
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--ui-text);
  }
  .panel-subtitle {
    margin-top: 0.25rem;
    color: var(--ui-muted);
    max-width: 60rem;
  }
  .panel-content {
    padding: 1.5rem;
  }
  .tabs {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .tab {
    padding: 0.375rem 0.875rem;
    border: 1px solid var(--ui-border);
    border-radius: 6px;
    color: var(--ui-text);
  }
  .tab[data-state="active"] {
    background: var(--ui-fill-main-bg);
    color: var(--ui-fill-main-text);
    border-color: var(--ui-fill-main-bg);
  }
  .message {
    padding: 0.75rem 1rem;
    border-radius: 6px;
    margin-bottom: 1rem;
  }
  .message.error {
    background: var(--ui-tone-error-bg);
    border: 1px solid var(--ui-tone-error-border);
    color: var(--ui-tone-error-text);
  }
  .message.success {
    background: var(--ui-tone-success-bg);
    border: 1px solid var(--ui-tone-success-border);
    color: var(--ui-tone-success-text);
  }
  .empty {
    color: var(--ui-muted);
  }
  .requests {
    width: 100%;
    border-collapse: collapse;
  }
  .requests th,
  .requests td {
    padding: 0.625rem 0.5rem;
    border-bottom: 1px solid var(--ui-border);
    text-align: left;
    vertical-align: top;
    color: var(--ui-text);
  }
  .requests th {
    color: var(--ui-muted);
    font-weight: 500;
  }
  .link {
    color: var(--ui-link);
  }
  .answer {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .comment {
    padding: 0.375rem 0.5rem;
    border: 1px solid var(--ui-border);
    border-radius: 6px;
    min-width: 14rem;
    background: var(--ui-card);
    color: var(--ui-text);
  }
  .btn-approve,
  .btn-reject {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.375rem 0.75rem;
    border-radius: 6px;
    border: 1px solid var(--ui-border);
  }
  .btn-approve {
    background: var(--ui-fill-main-bg);
    color: var(--ui-fill-main-text);
  }
</style>
