import { AxiosError, AxiosHeaders } from 'axios';
import { getApiErrorMessage } from './api-error.util';

function withBody(data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR', config, null, {
    status: 502,
    statusText: '',
    headers: {},
    config,
    data,
  });
}

describe('getApiErrorMessage', () => {
  it('joins array details (Joi validation errors)', () => {
    expect(getApiErrorMessage(withBody({ message: 'Bad', details: ['a is required', 'b'] }))).toBe(
      'a is required. b',
    );
  });

  it('accepts string details without crashing', () => {
    expect(getApiErrorMessage(withBody({ message: 'Bad', details: 'single detail' }))).toBe(
      'single detail',
    );
  });

  it('ignores non-string entries and falls back to message', () => {
    expect(getApiErrorMessage(withBody({ message: 'Server msg', details: [{ x: 1 }, 2, ''] }))).toBe(
      'Server msg',
    );
    expect(getApiErrorMessage(withBody({ message: 'Server msg', details: { x: 1 } }))).toBe(
      'Server msg',
    );
  });

  it('uses error field, then fallback', () => {
    expect(getApiErrorMessage(withBody({ error: 'Oops' }))).toBe('Oops');
    expect(getApiErrorMessage(withBody({ message: 42 }), 'Fallback')).toBe('Fallback');
    expect(getApiErrorMessage(withBody(undefined), 'Fallback')).toBe('Fallback');
  });

  it('handles plain errors and unknown values', () => {
    expect(getApiErrorMessage(new Error('plain'))).toBe('plain');
    expect(getApiErrorMessage('weird', 'Fallback')).toBe('Fallback');
  });
});
