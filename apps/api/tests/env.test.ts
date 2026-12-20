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

  it('rejects out-of-range, empty, fractional, or non-numeric ports', () => {
    expect(() => loadEnv({ API_PORT: '0' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: '-1' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: '4001.5' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: '70000' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: 'abc' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: '' })).toThrow('API_PORT');
    expect(() => loadEnv({ API_PORT: '   ' })).toThrow('API_PORT');
  });

  it('rejects blank API_HOST values', () => {
    expect(() => loadEnv({ API_HOST: '' })).toThrow('API_HOST');
    expect(() => loadEnv({ API_HOST: '   ' })).toThrow('API_HOST');
  });

  it('rejects unsupported NODE_ENV values', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow('NODE_ENV');
  });
});
