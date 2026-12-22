import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { isAxiosError } from 'axios';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import type { ApiResponse } from '../core/models/api-response.model';
import {
  AGENT_MAX_HISTORY_TURNS,
  AGENT_MAX_MESSAGE_LENGTH,
  IAgentChatDto,
  IAgentChatMessage,
  IAgentChatResult,
  IAgentHistoryMessage,
} from '../core/models/agent.model';
import { UserRole } from '../core/models/enums';
import { getApiErrorMessage } from '../core/utils/api-error.util';

/** Agent tools that change the customer's cart (directly or by placing an order). */
const CART_MUTATING_TOOLS = new Set([
  'addToCart',
  'updateCartItem',
  'removeFromCart',
  'placeOrder',
]);

/**
 * Holds the AI assistant conversation and talks to POST /agent/chat.
 * State lives here (not in the component) so it survives route changes;
 * it is cleared on logout so one user never sees another user's chat.
 */
@Injectable({ providedIn: 'root' })
export class AgentService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly cartService = inject(CartService);

  private readonly _messages = signal<IAgentChatMessage[]>([]);
  private readonly _isLoading = signal(false);
  private readonly _error = signal<string | null>(null);

  /** Conversation shown in the chat window, oldest first. */
  readonly messages = this._messages.asReadonly();
  /** True while waiting for the agent's reply. */
  readonly isLoading = this._isLoading.asReadonly();
  /** Last request error, or null. */
  readonly error = this._error.asReadonly();

  readonly hasMessages = computed(() => this._messages().length > 0);
  /** True when the last user message failed and can be retried. */
  readonly canRetry = computed(
    () => !this._isLoading() && this._lastFailedMessage() !== undefined,
  );

  private nextId = 1;
  /** Bumped on reset so replies from a previous session are ignored. */
  private sessionToken = 0;

  constructor() {
    effect(() => {
      if (!this.auth.isLoggedIn()) {
        this.reset();
      }
    });
  }

  /** Sends a new user message. Returns false if it was not sent (empty, too long, or busy). */
  async send(text: string): Promise<boolean> {
    const content = text.trim();
    if (!content || content.length > AGENT_MAX_MESSAGE_LENGTH || this._isLoading()) {
      return false;
    }

    const message: IAgentChatMessage = {
      id: this.nextId++,
      role: 'user',
      content,
      status: 'pending',
      createdAt: new Date(),
    };
    this._messages.update((list) => [...list, message]);
    await this._request(message.id);
    return true;
  }

  /** Re-sends the last failed user message. */
  async retry(): Promise<void> {
    const failed = this._lastFailedMessage();
    if (!failed || this._isLoading()) {
      return;
    }
    this._setStatus(failed.id, 'pending');
    await this._request(failed.id);
  }

  dismissError(): void {
    this._error.set(null);
  }

  /** Clears the conversation and ignores any reply still in flight. */
  reset(): void {
    this.sessionToken++;
    this._messages.set([]);
    this._isLoading.set(false);
    this._error.set(null);
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async _request(messageId: number): Promise<void> {
    const session = this.sessionToken;
    const message = this._messages().find((m) => m.id === messageId);
    if (!message) {
      return;
    }

    const dto: IAgentChatDto = {
      message: message.content,
      history: this._buildHistory(messageId),
    };

    this._isLoading.set(true);
    this._error.set(null);

    try {
      const res = await this.api.http.post<ApiResponse<IAgentChatResult>>('/agent/chat', dto);
      if (session !== this.sessionToken) {
        return;
      }

      const { reply, toolCalls } = this.api.unwrap(res);
      this._setStatus(messageId, 'sent');
      this._messages.update((list) => [
        ...list,
        {
          id: this.nextId++,
          role: 'assistant',
          content: reply?.trim() || '…',
          status: 'sent',
          createdAt: new Date(),
        },
      ]);
      this._syncAfterTools(toolCalls ?? []);
    } catch (error) {
      if (session !== this.sessionToken) {
        return;
      }
      this._setStatus(messageId, 'failed');
      this._error.set(this._toErrorMessage(error));
    } finally {
      if (session === this.sessionToken) {
        this._isLoading.set(false);
      }
    }
  }

  /**
   * Prior successful turns before `beforeId`, trimmed to the server's limits.
   * Failed messages are excluded so history always alternates cleanly.
   */
  private _buildHistory(beforeId: number): IAgentHistoryMessage[] {
    return this._messages()
      .filter((m) => m.id < beforeId && m.status === 'sent')
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, AGENT_MAX_MESSAGE_LENGTH),
      }))
      .slice(-AGENT_MAX_HISTORY_TURNS);
  }

  /** Keeps the nav cart badge accurate after the agent edits the cart. */
  private _syncAfterTools(toolCalls: { name: string }[]): void {
    const touchedCart = toolCalls.some((call) => CART_MUTATING_TOOLS.has(call.name));
    if (touchedCart && this.auth.activeRole() === UserRole.CUSTOMER) {
      void this.cartService.load().catch(() => undefined);
    }
  }

  private _lastFailedMessage(): IAgentChatMessage | undefined {
    const list = this._messages();
    const last = list[list.length - 1];
    return last?.role === 'user' && last.status === 'failed' ? last : undefined;
  }

  private _setStatus(id: number, status: IAgentChatMessage['status']): void {
    this._messages.update((list) => list.map((m) => (m.id === id ? { ...m, status } : m)));
  }

  private _toErrorMessage(error: unknown): string {
    if (isAxiosError(error)) {
      if (!error.response) {
        return 'Cannot reach the server. Check your connection and try again.';
      }
      // 503 = OPENAI_API_KEY not set on the server; don't surface config details to users.
      if (error.response.status === 503) {
        return 'The AI assistant is not available right now.';
      }
    }
    // 429 (rate limit) and 502 (provider errors) carry a user-facing server message.
    return getApiErrorMessage(error, 'The assistant could not answer. Please try again.');
  }
}
