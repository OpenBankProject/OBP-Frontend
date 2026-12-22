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
    import { untrack } from 'svelte';
    import { fade } from 'svelte/transition';
    import type { ToolMessage } from '$shared/opey/types';
    import { ToolError, ObpApiResponse, DefaultToolResponse, FormFillCard } from '.';
    import {
        Check,
        LoaderCircle,
        XCircle,
        AlertTriangle,
        CheckCircle,
        ChevronDown,
        ChevronUp,
    } from '@lucide/svelte';
	import ToolApprovalCard from '../ToolApprovalCard.svelte';
	import ConsentRequestCard from '../ConsentRequestCard.svelte';
	    interface Props {
        message: ToolMessage;
        onApprove?: (toolCallId: string, approvalLevel?: string) => Promise<void>;
        onDeny?: (toolCallId: string) => Promise<void>;
        batchApprovalGroup?: ToolMessage[];  // Other tools in the same batch
        onBatchSubmit?: (decisions: Map<string, { approved: boolean; level: string }>) => Promise<void>;
        onConsent?: (toolCallId: string, consentJwt: string) => Promise<void>;
        onConsentDeny?: (toolCallId: string, reason?: string) => Promise<void>;
        startExpanded?: boolean;  // Open the panel when it first appears, e.g. when the user reopens a folded tool call
        onExpandedChange?: (toolCallId: string, expanded: boolean) => void;  // Told each time the user opens or closes the panel
    }

    let { message, onApprove, onDeny, batchApprovalGroup, onBatchSubmit, onConsent, onConsentDeny, startExpanded = false, onExpandedChange }: Props = $props();

    // Check if this is part of a batch approval
    let isBatchApproval = $derived(!!batchApprovalGroup && batchApprovalGroup.length > 1);

    // Track batch decisions (only used if this is the first message in batch)
    // Seeded once from the batch; after that it holds the user's decisions.
    const initialBatch = untrack(() => batchApprovalGroup);
    let batchDecisions = $state(
        initialBatch
            ? new Map(
                initialBatch.map(tm => [
                    tm.toolCallId,
                    { approved: false, level: tm.defaultApprovalLevel || 'once' }
                ])
            )
            : new Map()
    );

    let isFirstInBatch = $derived(
        isBatchApproval && batchApprovalGroup?.[0]?.toolCallId === message.toolCallId
    );

    // Helper function for tool display names
    function getToolDisplayName(toolName: string): string {
        switch (toolName) {
            case 'retrieve_endpoints':
                return 'Endpoint Retrieval';
            case 'retrieve_glossary':
                return 'Glossary Retrieval';
            case 'list_endpoints_by_tag':
                return 'List Endpoints by Tag';
            case 'obp_requests':
                return 'OBP API Request';
            case 'set_form_fields':
                return 'Fill Form Fields';
            default:
                return toolName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        }
    }

    let isProcessing = $state(false);

    // Track expanded state - default collapsed unless waiting for approval/consent or error
    // A reopened panel starts open; later changes to startExpanded do not reset what the user chose.
    let manualToggle = $state<boolean | null>(untrack(() => startExpanded) ? true : null);

    function toggleExpanded() {
        manualToggle = !isExpanded;
        onExpandedChange?.(message.toolCallId, manualToggle);
    }
    let isExpanded = $derived(
        manualToggle ?? (
            message.waitingForApproval ||
            message.waitingForConsent ||
            message.status === 'error'
        )
    );

    // Individual approval handlers
    async function handleApprove(toolCallId: string, approvalLevel?: string) {
        if (isProcessing || message.approvalStatus === 'approved') return;
        isProcessing = true;
        try {
            if (isBatchApproval) {
                // Update batch decision
                const level = approvalLevel || message.defaultApprovalLevel || 'once';
                batchDecisions.set(toolCallId, { approved: true, level });
                batchDecisions = new Map(batchDecisions);
            } else if (onApprove) {
                await onApprove(toolCallId, approvalLevel);
            }
        } finally {
            isProcessing = false;
        }
    }

    async function handleDeny(toolCallId: string) {
        if (isProcessing || message.approvalStatus === 'denied') return;
        isProcessing = true;
        try {
            if (isBatchApproval) {
                // Update batch decision
                batchDecisions.set(toolCallId, { approved: false, level: 'once' });
                batchDecisions = new Map(batchDecisions);
            } else if (onDeny) {
                await onDeny(toolCallId);
            }
        } finally {
            isProcessing = false;
        }
    }

    // Batch approval bulk actions
    function approveAll() {
        batchApprovalGroup?.forEach(tm => {
            batchDecisions.set(tm.toolCallId, { approved: true, level: tm.defaultApprovalLevel || 'once' });
        });
        batchDecisions = new Map(batchDecisions);
    }

    function denyAll() {
        batchApprovalGroup?.forEach(tm => {
            batchDecisions.set(tm.toolCallId, { approved: false, level: 'once' });
        });
        batchDecisions = new Map(batchDecisions);
    }

    function approveSafe() {
        batchApprovalGroup?.forEach(tm => {
            if (tm.riskLevel === 'low') {
                batchDecisions.set(tm.toolCallId, { approved: true, level: 'session' });
            }
        });
        batchDecisions = new Map(batchDecisions);
    }

    async function handleBatchSubmit() {
        if (isProcessing || !onBatchSubmit) return;
        isProcessing = true;
        try {
            await onBatchSubmit(batchDecisions);
        } finally {
            isProcessing = false;
        }
    }

    // Count batch decisions
    let approvedCount = $derived(
        Array.from(batchDecisions.values()).filter(d => d.approved).length
    );
    let deniedCount = $derived(
        batchApprovalGroup ? batchApprovalGroup.length - approvedCount : 0
    );
    let allDecisionsMade = $derived(
        batchApprovalGroup?.every(tm => {
            const decision = batchDecisions.get(tm.toolCallId);
            return decision && (decision.approved || !decision.approved);
        }) ?? false
    );

    // Determine if approval UI should be shown
    let showApprovalInterface = $derived(
        message.waitingForApproval &&
        message.approvalStatus !== 'approved' &&
        message.approvalStatus !== 'denied'
    );

    // Determine if consent UI should be shown
    let showConsentInterface = $derived(
        message.waitingForConsent &&
        message.consentStatus === 'pending'
    );

    // Determine status display
    let statusDisplay = $derived.by(() => {
        if (message.status === 'error') return 'Error';
        if (message.approvalStatus === 'denied') return 'Denied';
        if (message.consentStatus === 'denied') return 'Consent Denied';
        if (message.waitingForConsent) return 'Awaiting Consent';
        if (message.waitingForApproval) return 'Awaiting Approval';
        if (message.isStreaming) return 'Executing...';
        if (message.toolOutput) return 'Complete';
        return 'Pending';
    });

    let statusIcon = $derived.by(() => {
        if (message.status === 'error') return XCircle;
        if (message.approvalStatus === 'denied') return XCircle;
        if (message.consentStatus === 'denied') return XCircle;
        if (message.waitingForConsent) return AlertTriangle;
        if (message.waitingForApproval) return AlertTriangle;
        if (message.isStreaming) return LoaderCircle;
        if (message.toolOutput) return CheckCircle;
        return LoaderCircle;
    });

    let statusColorClass = $derived.by(() => {
        if (message.status === 'error') return 'ui-text-error';
        if (message.approvalStatus === 'denied') return 'ui-text-error';
        if (message.consentStatus === 'denied') return 'ui-text-error';
        if (message.waitingForConsent) return 'ui-link';
        if (message.waitingForApproval) return 'ui-text-warning';
        if (message.isStreaming) return 'ui-text-warning';
        if (message.toolOutput) return 'ui-text-success';
        return 'ui-muted';
    });

    let shouldSpin = $derived(message.isStreaming && !message.waitingForApproval && !message.waitingForConsent);

    let borderColorClass = $derived.by(() => {
        if (message.status === 'error') return 'ui-tone-error';
        if (message.approvalStatus === 'denied') return 'ui-tone-error';
        if (message.consentStatus === 'denied') return 'ui-tone-error';
        if (message.waitingForConsent) return 'ui-tone-info';
        if (message.waitingForApproval) return 'ui-tone-warning';
        return 'ui-border';
    });

</script>

{#if isBatchApproval && isFirstInBatch}
    <!-- Batch Approval View -->
    <div class="card rounded-lg border-2 ui-tone-warning p-4 space-y-4 text-start">
        <!-- Header -->
        <div class="flex items-center justify-between">
            <div class="flex items-center gap-3">
                <AlertTriangle class="ui-text-warning" size={24} />
                <div>
                    <h3 class="text-lg font-semibold">Multiple Approvals Required</h3>
                    <p class="text-sm ui-muted">
                        {batchApprovalGroup?.length || 0} operations pending approval
                    </p>
                </div>
            </div>
            <div class="flex gap-2 text-sm">
                <span class="rounded-full px-3 py-1 ui-tone-success">
                    ✓ {approvedCount}
                </span>
                <span class="rounded-full px-3 py-1 ui-tone-error">
                    ✗ {deniedCount}
                </span>
            </div>
        </div>

        <!-- Bulk Actions -->
        <div class="flex gap-2">
            <button class="btn variant-filled-success btn-sm" onclick={approveAll}>
                <CheckCircle size={16} />
                Approve All
            </button>
            <button class="btn variant-filled-error btn-sm" onclick={denyAll}>
                <XCircle size={16} />
                Deny All
            </button>
            <button class="btn variant-filled-primary btn-sm" onclick={approveSafe}>
                <Check size={16} />
                Approve Low-Risk
            </button>
        </div>

        <!-- Individual Approvals -->
        <div class="space-y-3">
            {#each batchApprovalGroup || [] as toolMsg (toolMsg.toolCallId)}
                {@const decision = batchDecisions.get(toolMsg.toolCallId)}
                {@const hasDecision = decision && (decision.approved !== undefined)}

                {#if !hasDecision}
                    <!-- Pending approval -->
                    <ToolApprovalCard
                        toolMessage={toolMsg}
                        onApprove={handleApprove}
                        onDeny={handleDeny}
                    />
                {:else if decision.approved}
                    <!-- Approved -->
                    <div class="card rounded-lg border-2 ui-tone-success p-3">
                        <div class="flex items-center gap-3">
                            <CheckCircle class="ui-text-success" size={20} />
                            <div class="flex-1">
                                <div class="font-semibold text-sm">{toolMsg.toolName}</div>
                                <div class="text-xs ui-muted">
                                    Approved ({decision.level})
                                </div>
                            </div>
                        </div>
                    </div>
                {:else}
                    <!-- Denied -->
                    <div class="card rounded-lg border-2 ui-tone-error p-3">
                        <div class="flex items-center gap-3">
                            <XCircle class="ui-text-error" size={20} />
                            <div class="flex-1">
                                <div class="font-semibold text-sm">{toolMsg.toolName}</div>
                                <div class="text-xs ui-muted">
                                    Denied
                                </div>
                            </div>
                        </div>
                    </div>
                {/if}
            {/each}
        </div>

        <!-- Submit Button -->
        <div class="flex justify-end">
            <button
                class="btn variant-filled-primary"
                onclick={handleBatchSubmit}
                disabled={!allDecisionsMade || isProcessing}
            >
                {#if isProcessing}
                    <span class="animate-pulse">Submitting...</span>
                {:else if !allDecisionsMade}
                    Review All First
                {:else}
                    Submit All Decisions
                {/if}
            </button>
        </div>
    </div>
{:else if isBatchApproval}
    <!-- This is part of a batch but not the first - don't render, it's shown above -->
{:else}
    <!-- Single Tool Card (Simplified) -->
    <div class="card rounded-lg border-1 {borderColorClass} transition-all text-start ui-card" out:fade|global={{ duration: 300 }}>
        <!-- Card Header - Always Visible, Clickable to Expand -->
        <button
            type="button"
            class="w-full p-2 text-start flex items-center justify-between gap-3 ui-hover transition-colors rounded-lg"
            onclick={toggleExpanded}
        >
            {#if statusIcon}
                {@const StatusIcon = statusIcon}
                <div class="flex items-center gap-2 flex-shrink-0">
                    <StatusIcon
                        class="{statusColorClass} {shouldSpin ? 'animate-spin' : ''}"
                        size={18}
                    />
                    <span class="font-semibold text-sm">
                        {getToolDisplayName(message.toolName)}
                    </span>
                </div>
                <div class="flex-1 border-b mx-2 self-center ui-border"></div>
                <div class="flex items-center gap-2 flex-shrink-0">
                    <span class="text-xs {statusColorClass}">
                        {statusDisplay}
                    </span>
                    {#if isExpanded}
                        <ChevronUp class="ui-muted" size={18} />
                    {:else}
                        <ChevronDown class="ui-muted" size={18} />
                    {/if}
                </div>
            {/if}
        </button>

        <!-- Expandable Content -->
        {#if isExpanded}
            <div class="border-t p-4 space-y-4 ui-border">
                <!-- Approval Interface -->
                {#if showApprovalInterface}
                    <ToolApprovalCard
                        toolMessage={message}
                        onApprove={handleApprove}
                        onDeny={handleDeny}
                    />
                {/if}

                <!-- Consent Interface -->
                {#if showConsentInterface && onConsent && onConsentDeny}
                    <ConsentRequestCard
                        toolMessage={message}
                        {onConsent}
                        onDeny={onConsentDeny}
                    />
                {/if}

                <!-- Tool Input -->
                {#if message.toolInput}
                    <div class="space-y-2">
                        <h4 class="text-sm font-semibold ui-text">Tool Input</h4>
                        <pre class="text-xs ui-panel p-3 rounded-lg border overflow-x-auto max-h-60 text-start ui-border">{JSON.stringify(message.toolInput, null, 2)}</pre>
                    </div>
                {/if}

                <!-- Tool Output -->
                {#if message.toolOutput || message.status === 'error'}
                    <div class="space-y-2">
                        <h4 class="text-sm font-semibold ui-text">Tool Output</h4>
                        {#if message.status === 'error'}
                            <ToolError {message} />
                        {:else if message.clientExecuted || message.toolName === 'set_form_fields'}
                            <FormFillCard {message} />
                        {:else if message.toolName === 'obp_requests'}
                            <ObpApiResponse {message} />
                        {:else}
                            <DefaultToolResponse {message} />
                        {/if}
                    </div>
                {:else if message.isStreaming}
                    <div class="flex items-center gap-2 text-sm italic ui-muted">
                        <LoaderCircle class="animate-spin" size={16} />
                        {message.waitingForConsent || message.waitingForApproval ? 'Waiting for user approval...' : 'Executing...'}
                    </div>
                {/if}
            </div>
        {/if}
    </div>
{/if}
