import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AgentService } from '../../services/agent.service';
import { AuthService } from '../../services/auth.service';
import { UserRole } from '../../core/models/enums';
import { AGENT_MAX_MESSAGE_LENGTH } from '../../core/models/agent.model';

/** Starter prompts per role, matching the tools the agent exposes to that role. */
const SUGGESTIONS: Record<UserRole, string[]> = {
  [UserRole.CUSTOMER]: [
    "What's on the menu?",
    "What's in my cart?",
    'Where is my order?',
    'Are you open now?',
  ],
  [UserRole.KITCHEN]: ['Which orders are waiting in the kitchen?', 'Are you open now?'],
  [UserRole.DELIVERY]: ['Which orders are ready for delivery?', 'Are you open now?'],
  [UserRole.ADMIN]: ["Show me today's sales summary", 'Show all open orders', 'Are you open now?'],
};

/**
 * Floating AI assistant: a FAB that opens a chat window.
 * Mounted once in the app shell; conversation state lives in AgentService.
 */
@Component({
  selector: 'app-agent-chat',
  standalone: true,
  imports: [DatePipe, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './agent-chat.component.html',
  styleUrl: './agent-chat.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
})
export class AgentChatComponent {
  private readonly agent = inject(AgentService);
  private readonly auth = inject(AuthService);

  private readonly messageList = viewChild<ElementRef<HTMLElement>>('messageList');
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');

  readonly isLoggedIn = this.auth.isLoggedIn;
  readonly messages = this.agent.messages;
  readonly isLoading = this.agent.isLoading;
  readonly error = this.agent.error;
  readonly canRetry = this.agent.canRetry;
  readonly hasMessages = this.agent.hasMessages;

  readonly isOpen = signal(false);
  readonly draft = signal('');

  readonly maxLength = AGENT_MAX_MESSAGE_LENGTH;
  readonly suggestions = computed(() => {
    const role = this.auth.activeRole();
    return role ? SUGGESTIONS[role] : [];
  });
  readonly showCounter = computed(() => this.draft().length > this.maxLength * 0.8);
  readonly canSend = computed(() => this.draft().trim().length > 0 && !this.isLoading());

  constructor() {
    // Close the window when the session ends.
    effect(() => {
      if (!this.isLoggedIn()) {
        this.isOpen.set(false);
        this.draft.set('');
      }
    });

    // Keep the newest message in view and focus the input when the window opens.
    afterRenderEffect(() => {
      this.messages();
      this.isLoading();
      this.error();
      const list = this.messageList()?.nativeElement;
      if (list) {
        list.scrollTop = list.scrollHeight;
      }
    });

    afterRenderEffect(() => {
      if (this.isOpen()) {
        this.input()?.nativeElement.focus();
      }
    });
  }

  toggle(): void {
    this.isOpen.update((open) => !open);
  }

  close(): void {
    this.isOpen.set(false);
  }

  onInput(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  /** Enter sends; Shift+Enter inserts a newline. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void this.send();
    }
  }

  async send(text = this.draft()): Promise<void> {
    if (!text.trim() || this.isLoading()) {
      return;
    }
    this.draft.set('');
    const sent = await this.agent.send(text);
    if (!sent) {
      this.draft.set(text);
    }
  }

  retry(): void {
    void this.agent.retry();
  }

  dismissError(): void {
    this.agent.dismissError();
  }

  clear(): void {
    this.agent.reset();
    this.draft.set('');
  }
}
