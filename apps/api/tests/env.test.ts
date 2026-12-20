import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

describe('API runtime env validation', () => {
  it('uses safe defaults when optional variables are omitted', () => {
    expect(loadEnv({})).toEqual({
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: 4001,
    });
  });

  it('parses valid explicit values', () => {
    expect(
      loadEnv({
        NODE_ENV: 'production',
        API_HOST: '0.0.0.0',
        API_PORT: '8080',
      }),
    ).toEqual({
      NODE_ENV: 'production',
      API_HOST: '0.0.0.0',
      API_PORT: 8080,
    });
  });

  it.each([
    '0',
    '-1',
    '4001.5',
    '4001.0',
    '04001',
    '0x10',
    '0o10',
    '0b10',
    '1e3',
    '+4001',
    '70000',
    'abc',
    '',
    '   ',
  ])('rejects invalid API_PORT value: %s', (port) => {
    expect(() => loadEnv({ API_PORT: port })).toThrow('API_PORT');
  });

  it('trims valid base-10 API_PORT and accepts IPv6 hosts', () => {
    expect(loadEnv({ API_PORT: ' 4001 ', API_HOST: '::1' })).toEqual({
      NODE_ENV: 'development',
      API_HOST: '::1',
      API_PORT: 4001,
    });
  });

  it.each([
    '',
    '   ',
    '127.0.0.1 extra',
    'http://127.0.0.1',
    'http:127.0.0.1',
    '[::1]',
    '127.0.0.1:4001',
    '127.0.0.1/path',
    'localhost?x=1',
    'localhost#frag',
    '999.999.999.999',
  ])('rejects invalid API_HOST value: %s', (host) => {
    expect(() => loadEnv({ API_HOST: host })).toThrow('API_HOST');
  });

  it('accepts valid DNS hostnames for API_HOST', () => {
    expect(loadEnv({ API_HOST: 'localhost' }).API_HOST).toBe('localhost');
    expect(loadEnv({ API_HOST: 'api.internal' }).API_HOST).toBe('api.internal');
  });

  it('rejects unsupported NODE_ENV values', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow('NODE_ENV');
  });
});
