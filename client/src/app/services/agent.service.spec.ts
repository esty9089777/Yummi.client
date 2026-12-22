import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AxiosError, AxiosHeaders } from 'axios';
import { AgentService } from './agent.service';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { UserRole } from '../core/models/enums';

function ok(reply: string, toolCalls: { name: string }[] = []) {
  return { data: { success: true, data: { reply, toolCalls } } };
}

function httpError(status: number, message?: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR', config, null, {
    status,
    statusText: '',
    headers: {},
    config,
    data: message ? { success: false, message } : {},
  });
}

describe('AgentService', () => {
  let service: AgentService;
  let post: ReturnType<typeof vi.fn>;
  let cartLoad: ReturnType<typeof vi.fn>;
  const isLoggedIn = signal(true);
  const activeRole = signal<UserRole | null>(UserRole.CUSTOMER);

  beforeEach(() => {
    isLoggedIn.set(true);
    activeRole.set(UserRole.CUSTOMER);
    post = vi.fn();
    cartLoad = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ApiService,
          useValue: { http: { post }, unwrap: (res: { data: { data: unknown } }) => res.data.data },
        },
        { provide: AuthService, useValue: { isLoggedIn, activeRole } },
        { provide: CartService, useValue: { load: cartLoad } },
      ],
    });
    service = TestBed.inject(AgentService);
  });

  it('sends the message and appends the reply', async () => {
    post.mockResolvedValue(ok('שלום!'));

    await service.send('  Hello  ');

    expect(post).toHaveBeenCalledWith('/agent/chat', { message: 'Hello', history: [] });
    expect(service.messages().map((m) => [m.role, m.content, m.status])).toEqual([
      ['user', 'Hello', 'sent'],
      ['assistant', 'שלום!', 'sent'],
    ]);
    expect(service.isLoading()).toBe(false);
  });

  it('sends prior turns as history, excluding failed messages, capped at 10', async () => {
    post.mockResolvedValue(ok('ok'));
    for (let i = 0; i < 6; i++) {
      await service.send(`q${i}`);
    }
    post.mockRejectedValueOnce(httpError(502, 'boom'));
    await service.send('failed one');
    post.mockResolvedValue(ok('ok'));
    await service.send('last');

    const { history } = post.mock.calls.at(-1)![1];
    expect(history).toHaveLength(10);
    expect(history.some((h: { content: string }) => h.content === 'failed one')).toBe(false);
    expect(history.at(-1)).toEqual({ role: 'assistant', content: 'ok' });
  });

  it('ignores empty or over-long input', async () => {
    expect(await service.send('   ')).toBe(false);
    expect(await service.send('x'.repeat(2001))).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('marks the message failed, shows the server message, and retries it', async () => {
    post.mockRejectedValueOnce(httpError(429, 'Too many requests. Please try again in 30s.'));
    await service.send('Hi');

    expect(service.messages()[0].status).toBe('failed');
    expect(service.error()).toBe('Too many requests. Please try again in 30s.');
    expect(service.canRetry()).toBe(true);

    post.mockResolvedValue(ok('Hello'));
    await service.retry();

    expect(post).toHaveBeenCalledTimes(2);
    expect(service.error()).toBeNull();
    expect(service.messages().map((m) => m.status)).toEqual(['sent', 'sent']);
  });

  it('hides server config details when the assistant is not configured (503)', async () => {
    post.mockRejectedValue(httpError(503, 'AI assistant is not configured. Set OPENAI_API_KEY.'));
    await service.send('Hi');
    expect(service.error()).toBe('The AI assistant is not available right now.');
  });

  it('reports network errors', async () => {
    post.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
    await service.send('Hi');
    expect(service.error()).toContain('Cannot reach the server');
  });

  it('refreshes the cart after a cart-changing tool call', async () => {
    post.mockResolvedValue(ok('Added', [{ name: 'addToCart' }]));
    await service.send('Add a pizza');
    expect(cartLoad).toHaveBeenCalled();

    cartLoad.mockClear();
    post.mockResolvedValue(ok('Menu', [{ name: 'getMenu' }]));
    await service.send('Menu?');
    expect(cartLoad).not.toHaveBeenCalled();
  });

  it('clears the conversation on logout and drops replies still in flight', async () => {
    let resolve!: (value: unknown) => void;
    post.mockReturnValue(new Promise((r) => (resolve = r)));
    const pending = service.send('Hi');

    isLoggedIn.set(false);
    TestBed.tick();
    resolve(ok('late reply'));
    await pending;

    expect(service.messages()).toEqual([]);
    expect(service.isLoading()).toBe(false);
  });
});
