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
import { createLogger } from '$shared/utils/logger';
const logger = createLogger('ChatController');
import type { ChatService, StreamEvent } from '../services/ChatService';
import type { ClientToolHandler, ToolMessage, UserMessage } from '../types';
import { ChatState } from '../state/ChatState';

export class ChatController {
	private toolInstanceCounts: Record<string, number> = {};
	private authRefreshCallback?: () => Promise<void>;
	private clientToolHandlers: Record<string, ClientToolHandler> = {};

	constructor(
		private service: ChatService,
		public state: ChatState
	) {

		service.onStreamEvent((event: StreamEvent) => {
			logger.debug('Received stream event:', event);
			try {
				switch (event.type) {
				case 'auth_refresh_needed':
					logger.info('Auth refresh needed - triggering callback');
					if (this.authRefreshCallback) {
						// Tell the user when the session cannot be renewed
						this.authRefreshCallback().catch((error) => {
							logger.error('Failed to refresh the session:', error);
							state.removeLoadingMessages();
							state.addMessage({
								id: crypto.randomUUID(),
								role: 'error',
								message: '',
								timestamp: new Date(),
								error: 'Your session could not be renewed. Please log in again.'
							});
						});
					}
					break;
				case 'user_message_confirmed':
					logger.debug(`User message confirmed - backend ID: ${event.messageId}, correlation ID: ${event.correlationId}`);
					state.syncUserMessage(event.messageId, event.correlationId);
					break;
					case 'thread_sync':
						logger.debug(`Syncing thread_id with backend: ${event.threadId}`);
						state.syncThreadId(event.threadId);
						break;
					case 'conversation_recorded':
						state.setConversationRecord({
							status: event.status,
							entityName: event.entityName,
							recordId: event.recordId,
							messageCount: event.messageCount,
							detail: event.detail
						});
						break;
					case 'assistant_start':
						logger.debug(`assistant_start: Creating new assistant message with ID: ${event.messageId}`);
						// Remove any loading messages before adding the actual assistant message
						state.removeLoadingMessages();
						state.addMessage({
							id: event.messageId,
							role: 'assistant',
							message: '',
							timestamp: event.timestamp,
							isStreaming: true
						});
						break;
					case 'assistant_token':
						logger.debug(`assistant_token: Appending token to message ID: ${event.messageId}`);
						state.appendToMessage(event.messageId, event.token);
						break;
					case 'assistant_complete':
						logger.debug('Marking assistant message as complete:', event);
						state.markMessageComplete(event.messageId);
						state.setTokenUsage(event.usage);
						break;
					case 'tool_start':
						// Remove the approval request message now that the tool is starting
						state.removeApprovalRequest(event.toolCallId);

						// Assign instance number for this tool type
						const instanceNumber = this.assignToolInstance(event.toolName);

						state.addToolMessage({
							id: event.toolCallId,
							role: 'tool',
							message: '',
							timestamp: new Date(),
							toolCallId: event.toolCallId,
							toolName: event.toolName,
							toolInput: event.toolInput,
							isStreaming: true,
							instanceNumber: instanceNumber
						} as ToolMessage); // Cast to ToolMessage for type safety
						break;
					case 'tool_token':
						// We currently dont stream tool ouput, but keep for future compatibility
						// No action needed for tool token in this implementation
						break;
					case 'tool_complete':
						// Debug logging for tool completion
						logger.debug(`Received tool_complete event for ${event.toolCallId}`);
						logger.debug(
							`Tool output: ${JSON.stringify(event.toolOutput)?.substring(0, 200)}...`
						);
						logger.debug(`Tool status: ${event.status}`);

						// Update the toolMessage with the output and status
						const updates: Partial<ToolMessage> = {
							toolOutput: event.toolOutput,
							status: event.status
						};

						// If the tool failed, also set error message from output if available
						if (event.status === 'error' && event.toolOutput) {
							const errorOutput =
								typeof event.toolOutput === 'string'
									? event.toolOutput
									: JSON.stringify(event.toolOutput);
							updates.error = `Tool execution failed: ${errorOutput}`;
						}

						state.updateToolMessage(event.toolCallId, updates);
						state.markMessageComplete(event.toolCallId);
						logger.debug(
							`FRONTEND_DEBUG: Tool message updated and marked complete for ${event.toolCallId}`
						);
						break;
					case 'error':
						// Always remove loading messages when an error occurs
						state.removeLoadingMessages();

						if (event.messageId) {
							// Check if this is a tool message - if so, skip updating since tool errors
							// are already handled by the tool_complete event with status: 'error'
							const message = state.getMessage(event.messageId);
							if (message && message.role !== 'tool') {
								state.updateMessage(event.messageId, { error: event.error });
							}
						} else {
							// System error - add new error message only if it's not a tool error
							// Tool errors are already displayed via the tool message component
							state.addMessage({
								id: crypto.randomUUID(),
								role: 'error',
								message: '',
								timestamp: new Date(),
								error: event.error
							});
						}
						break;
					case 'approval_request':
						state.addApprovalRequest(
							event.toolCallId,
							event.toolName,
							event.toolInput,
							event.message,
							{
								riskLevel: event.riskLevel,
								affectedResources: event.affectedResources,
								reversible: event.reversible,
								estimatedImpact: event.estimatedImpact,
								similarOperationsCount: event.similarOperationsCount,
								availableApprovalLevels: event.availableApprovalLevels,
								defaultApprovalLevel: event.defaultApprovalLevel
							}
						);
						break;
					case 'batch_approval_request':
						logger.debug(`Received batch approval request for ${event.toolCalls.length} tools`);
						state.addBatchApprovalRequest(event.toolCalls);
						break;
					case 'client_tool_call':
						// The browser executes this tool; fire-and-forget so the
						// (synchronous) event switch is not blocked. Errors are
						// reported back to Opey inside the handler, never thrown.
						void this.handleClientToolCall(event);
						break;
					case 'consent_request':
						logger.debug(`Received consent request for tool ${event.toolCallId}, operation: ${event.operationId}, roles: ${JSON.stringify(event.requiredRoles)}, count: ${event.toolCallCount}, bankId: ${event.bankId}, accountId: ${event.accountId}, viewId: ${event.viewId}, requiresViewAccess: ${event.requiresViewAccess}, isUserScoped: ${event.isUserScoped}`);
						state.addConsentRequest(
							event.toolCallId,
							event.toolName,
							event.operationId,
							event.requiredRoles,
							event.toolCallCount,
							event.bankId ?? undefined,
							event.accountId ?? undefined,
							event.viewId ?? undefined,
							event.requiresViewAccess ?? false,
							event.isUserScoped ?? false,
							event.myResources ?? null
						);
						break;
				}
			} catch (error) {
				logger.error('Error processing stream event:', error, event);
			}
		});

		service.onError(err => {
			
			this.state.removeLoadingMessages();

			// Don't show errors for aborted streams - user already sees "generation stopped" message
			if (err.message && err.message.includes('BodyStreamBuffer was aborted')) {
				logger.debug('Stream was aborted by user, skipping error message');
				return;
			}

			state.addMessage({
				id: crypto.randomUUID(),
				role: 'error',
				message: '',
				timestamp: new Date(),
				error: err.message
			});
		})

		// // EXISTING: Fallback for non-streaming services
		// service.onToolMessage(msg => state.addMessage(msg));
		// // service.onError(err =>
		// //     state.addMessage({
		// //         id: crypto.randomUUID(),
		// //         role: 'assistant',
		// //         message: '',
		// //         timestamp: new Date(),
		// //         error: err.message
		// //     })
		// // );
		// //service.onAssistantMessage(msg => state.addMessage(msg));
	}

	send(text: string): Promise<void> {
		// Generate correlation ID for tracking
		const correlationId = crypto.randomUUID();
		
		const msg: UserMessage = {
			id: correlationId, // Use correlation ID as temporary ID
			correlationId: correlationId, // Also store explicitly
			role: 'user',
			message: text,
			timestamp: new Date(),
			isPending: true // Mark as pending until backend confirms
		};
		this.state.addMessage(msg);

		// Add a loading message to show user that assistant is thinking
		const loadingMessageId = crypto.randomUUID();
		this.state.addMessage({
			id: loadingMessageId,
			role: 'assistant',
			message: '',
			timestamp: new Date(),
			isLoading: true
		});

		logger.debug(`Sending message with correlation ID: ${correlationId}`);

		// Backend will emit user_message_confirmed event with the real ID
		// The event handler will update this message with the backend ID
		return this.service.send(msg, this.state.getThreadId());
	}

	/**
	 * Approve a tool call that's waiting for user approval.
	 * Updates the UI state optimistically and sends approval to backend.
	 * 
	 * @param toolCallId - The tool call ID to approve
	 * @param approvalLevel - Optional approval level (defaults to the tool's defaultApprovalLevel or 'user')
	 */
	/**
	 * Register the client-executed tools this page can perform (e.g.
	 * set_form_fields writing into a form). Called by OpeyChat with the
	 * handlers the embedding page supplied; replaces any previous set.
	 */
	setClientToolHandlers(handlers: Record<string, ClientToolHandler> | undefined): void {
		this.clientToolHandlers = handlers ?? {};
	}

	/**
	 * Execute a client tool locally and resume the paused graph with its result.
	 * ALWAYS sends a result — a missing handler or a throwing handler reports
	 * status "error" so the interrupt never dangles.
	 */
	private async handleClientToolCall(event: {
		toolCallId: string;
		toolName: string;
		toolInput: Record<string, any>;
	}): Promise<void> {
		const { toolCallId, toolName, toolInput } = event;
		const threadId = this.state.getThreadId();

		// tool_start normally created the message before the interrupt fired;
		// cover the gap in case it was missed (e.g. reconnect).
		if (this.state.getToolMessageByCallId(toolCallId)) {
			this.state.updateToolMessage(toolCallId, { clientExecuted: true });
		} else {
			this.state.addToolMessage({
				id: toolCallId,
				role: 'tool',
				message: '',
				timestamp: new Date(),
				toolName,
				toolCallId,
				toolInput,
				clientExecuted: true,
				isStreaming: true
			});
		}

		const handler = this.clientToolHandlers[toolName];
		if (!handler) {
			const error = `This page has no handler for client tool '${toolName}'`;
			logger.warn(error);
			this.state.updateToolMessage(toolCallId, { clientResult: { status: 'error', error } });
			await this.sendClientToolResultSafely(toolCallId, 'error', { error }, threadId);
			return;
		}

		try {
			const result = ((await handler(toolInput)) ?? {}) as Record<string, unknown>;
			this.state.updateToolMessage(toolCallId, {
				clientResult: { status: 'applied', ...result }
			});
			await this.sendClientToolResultSafely(toolCallId, 'applied', result, threadId);
		} catch (e) {
			const error = e instanceof Error ? e.message : String(e);
			logger.error(`Client tool '${toolName}' failed:`, e);
			this.state.updateToolMessage(toolCallId, { clientResult: { status: 'error', error } });
			await this.sendClientToolResultSafely(toolCallId, 'error', { error }, threadId);
		}
	}

	/** Send the result without letting a transport failure escape the fire-and-forget call. */
	private async sendClientToolResultSafely(
		toolCallId: string,
		status: 'applied' | 'rejected' | 'error',
		result: Record<string, unknown>,
		threadId: string
	): Promise<void> {
		try {
			await this.service.sendClientToolResult(toolCallId, status, result, threadId);
		} catch (e) {
			logger.error('Failed to send client tool result:', e);
			this.state.updateToolMessage(toolCallId, {
				status: 'error',
				toolOutput: 'Failed to report the result back to Opey',
				isStreaming: false
			});
		}
	}

	async approveToolCall(toolCallId: string, approvalLevel?: string): Promise<void> {
		logger.debug(`Approving tool call: ${toolCallId} with level: ${approvalLevel || 'default'}`);

		// Get the tool message to access its default approval level
		const toolMessage = this.state.getToolMessageByCallId(toolCallId);
		const levelToUse = approvalLevel || toolMessage?.defaultApprovalLevel || 'user';

		// Update state optimistically
		this.state.updateApprovalRequest(toolCallId, true);
		this.state.updateToolMessage(toolCallId, {
			approvalStatus: 'approved',
			approvalLevel: levelToUse,
			waitingForApproval: false
			// Note: isStreaming will be set to true when tool_start event arrives
		});

		try {
			await this.service.sendApproval(toolCallId, true, this.state.getThreadId(), levelToUse);
		} catch (error) {
			logger.error(`Failed to send approval for ${toolCallId}:`, error);
			// Revert optimistic update on error
			this.state.updateToolMessage(toolCallId, {
				approvalStatus: undefined,
				approvalLevel: undefined,
				waitingForApproval: true,
				error: `Failed to send approval: ${error instanceof Error ? error.message : 'Unknown error'}`
			});
			throw error;
		}
	}

	/**
	 * Deny a tool call that's waiting for user approval.
	 * Updates the UI state and sends denial to backend.
	 */
	async denyToolCall(toolCallId: string): Promise<void> {
		logger.debug(`Denying tool call: ${toolCallId}`);

		// Update state
		this.state.updateApprovalRequest(toolCallId, false);
		this.state.updateToolMessage(toolCallId, {
			approvalStatus: 'denied',
			waitingForApproval: false,
			isStreaming: false,
			status: 'error',
			toolOutput: 'Tool execution was denied by user'
		});

		try {
			await this.service.sendApproval(toolCallId, false, this.state.getThreadId());
		} catch (error) {
			logger.error(`Failed to send denial for ${toolCallId}:`, error);
			// Error sending denial - but user already saw it as denied, so just log
			this.state.updateToolMessage(toolCallId, {
				error: `Failed to send denial: ${error instanceof Error ? error.message : 'Unknown error'}`
			});
		}
	}

	/**
	 * Submit batch approval decisions for multiple tool calls at once.
	 * 
	 * @param decisions - Map of toolCallId to approval decision and level
	 */
	async submitBatchApproval(
		decisions: Map<string, { approved: boolean; level: string }>
	): Promise<void> {
		logger.debug(`Submitting batch approval for ${decisions.size} tools`);

		// Update state optimistically for all decisions
		decisions.forEach((decision, toolCallId) => {
			this.state.updateApprovalRequest(toolCallId, decision.approved);

			if (decision.approved) {
				this.state.updateToolMessage(toolCallId, {
					approvalStatus: 'approved',
					approvalLevel: decision.level,
					waitingForApproval: false
					// isStreaming will be set to true when tool_start event arrives
				});
			} else {
				this.state.updateToolMessage(toolCallId, {
					approvalStatus: 'denied',
					waitingForApproval: false,
					isStreaming: false,
					status: 'error',
					toolOutput: 'Tool execution was denied by user'
				});
			}
		});

		try {
			// Convert Map to Record format expected by backend
			const batchDecisions: Record<string, { approved: boolean; level: string }> = {};
			decisions.forEach((decision, toolCallId) => {
				batchDecisions[toolCallId] = decision;
			});

			await this.service.sendBatchApproval(batchDecisions, this.state.getThreadId());
		} catch (error) {
			logger.error('Failed to send batch approval:', error);
			// Revert optimistic updates on error
			decisions.forEach((decision, toolCallId) => {
				this.state.updateToolMessage(toolCallId, {
					approvalStatus: undefined,
					approvalLevel: undefined,
					waitingForApproval: true,
					error: `Failed to send approval: ${error instanceof Error ? error.message : 'Unknown error'}`
				});
			});
			throw error;
		}
	}

	/**
	 * Grant consent by sending the Consent-JWT back to the backend.
	 * The backend will inject the JWT into the tool call headers and retry.
	 */
	async grantConsent(toolCallId: string, consentJwt: string): Promise<void> {
		logger.debug(`Granting consent for tool call: ${toolCallId}`);

		// Update state optimistically
		this.state.updateConsentRequest(toolCallId, true);

		try {
			await this.service.sendConsentResponse(toolCallId, consentJwt, this.state.getThreadId());
		} catch (error) {
			logger.error(`Failed to send consent for ${toolCallId}:`, error);
			// Revert optimistic update on error
			this.state.updateToolMessage(toolCallId, {
				waitingForConsent: true,
				consentStatus: 'pending',
				error: `Failed to send consent: ${error instanceof Error ? error.message : 'Unknown error'}`
			});
			throw error;
		}
	}

	/**
	 * Deny consent — sends null consent_jwt to the backend.
	 * The backend will handle the denial and the stream will continue.
	 * `reason` (e.g. the consent-creation failure message) travels with the denial
	 * so the agent learns WHY and can propose a fix instead of just seeing a refusal.
	 */
	async denyConsent(toolCallId: string, reason?: string): Promise<void> {
		logger.debug(`Denying consent for tool call: ${toolCallId}`, reason ? { reason } : undefined);

		// Update state
		this.state.updateConsentRequest(toolCallId, false);
		this.state.updateToolMessage(toolCallId, {
			status: 'error',
			toolOutput: reason ? `Consent could not be granted: ${reason}` : 'Consent was denied by user'
		});

		try {
			await this.service.sendConsentResponse(toolCallId, null, this.state.getThreadId(), reason);
		} catch (error) {
			logger.error(`Failed to send consent denial for ${toolCallId}:`, error);
			this.state.updateToolMessage(toolCallId, {
				error: `Failed to send consent denial: ${error instanceof Error ? error.message : 'Unknown error'}`
			});
		}
	}

	/**
	 * Get all pending consent requests from the state.
	 */
	getPendingConsentRequests(): ToolMessage[] {
		return this.state.getPendingConsentRequests();
	}

	/**
	 * Get all pending approval requests from the state.
	 */
	getPendingApprovals(): ToolMessage[] {
		return this.state.getPendingApprovals();
	}

	/**
	 * Stop the current streaming response.
	 */
	async stop(): Promise<void> {
		logger.debug('Stopping chat stream');

		// First mark all streaming messages as complete to prevent appending
		this.state.stopAllStreaming();

		// Then call the service to stop the backend stream
		await this.service.cancel(this.state.getThreadId());
	}

	/**
	 * Regenerate the assistant's response starting from a specific user message.
	 * Removes all messages after the specified message and requests a new response.
	 * 
	 * @param messageId - The ID of the user message to regenerate from
	 */
	async regenerate(messageId: string): Promise<void> {
		logger.debug(`Regenerating response from message: ${messageId}`);

		// Remove all messages after this one
		this.state.removeMessagesAfter(messageId);

		// Add a loading message to show user that assistant is thinking
		const loadingMessageId = crypto.randomUUID();
		this.state.addMessage({
			id: loadingMessageId,
			role: 'assistant',
			message: '',
			timestamp: new Date(),
			isLoading: true
		});

		try {
			await this.service.regenerate(messageId, this.state.getThreadId());
		} catch (error) {
			logger.error(`Failed to regenerate from ${messageId}:`, error);
			// Remove the loading message on error
			this.state.removeLoadingMessages();
			throw error;
		}
	}

	private assignToolInstance(toolName: string): number {
		if (!this.toolInstanceCounts[toolName]) {
			this.toolInstanceCounts[toolName] = 0;
		}
		this.toolInstanceCounts[toolName]++;
		return this.toolInstanceCounts[toolName];
	}

	async cancel(): Promise<void> {
		await this.service.cancel(this.state.getThreadId());
	}

	/**
	 * Register a callback to be called when auth refresh is needed (401 from Opey).
	 * The callback should refresh the session and return a promise that resolves when done.
	 */
	onAuthRefreshNeeded(callback: () => Promise<void>): void {
		this.authRefreshCallback = callback;
	}
}
