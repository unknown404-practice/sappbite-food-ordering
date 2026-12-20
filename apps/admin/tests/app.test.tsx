import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../src/app/App';
import { DEFAULT_API_BASE_URL, resolveApiBaseUrl } from '../src/lib/env';

describe('Admin shell', () => {
  it('redirects root route to /login placeholder and keeps form disabled until Day 3', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeDisabled();
    expect(screen.getByLabelText(/password/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /unavailable until day 3/i })).toBeDisabled();
    expect(screen.getByText(/SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED/i)).toBeInTheDocument();
  });

  it('renders 404 card for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /admin page not found/i })).toBeInTheDocument();
  });

  it('normalizes configured API base URL and falls back cleanly', () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('')).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('http://localhost:4001/api/v1/')).toBe('http://localhost:4001/api/v1');
    expect(resolveApiBaseUrl('https://api.sappbite.example/api/v1/')).toBe(
      'https://api.sappbite.example/api/v1',
    );
    expect(resolveApiBaseUrl('/api/v1/')).toBe('/api/v1');
  });

  it.each([
    '///',
    '//evil.example/api/v1',
    '/\\evil.example',
    '/api/v1\\evil',
    'javascript:alert(1)',
    'http:localhost:4001/api/v1',
    'http://user:pass@localhost:4001/api/v1',
    'http://:@localhost:4001/api/v1',
    'http://@localhost:4001/api/v1',
    'http://localhost:4001/api/v1?debug=1',
    'http://localhost:4001/api/v1?',
    'http://localhost:4001/api/v1?/',
    'http://localhost:4001/api/v1#frag',
    'http://localhost:4001/api/v1#',
    'http://localhost:4001/\tapi/v1',
    '/api/v1?debug=1',
    '/api/\nv1',
    'not-a-url',
  ])('rejects invalid API base URL: %s', (rawValue) => {
    expect(() => resolveApiBaseUrl(rawValue)).toThrow('Invalid VITE_API_BASE_URL');
  });
});
