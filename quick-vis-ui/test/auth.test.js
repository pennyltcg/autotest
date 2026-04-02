import { describe, it } from 'node:test';
import assert from 'node:assert';
import { assertApiAuthorized } from '../src/auth.js';

describe('assertApiAuthorized', () => {
  it('allows all when bind is loopback and requireToken false', () => {
    assert.doesNotThrow(() =>
      assertApiAuthorized(
        { server: { requireToken: false, token: 'x' } },
        { headers: {} },
        '127.0.0.1'
      )
    );
  });
  it('rejects when bind is 0.0.0.0 and no bearer', () => {
    assert.throws(
      () =>
        assertApiAuthorized(
          { server: { requireToken: false, token: 'secret' } },
          { headers: {} },
          '0.0.0.0'
        ),
      /Unauthorized/
    );
  });
  it('accepts valid bearer when bind is 0.0.0.0', () => {
    assert.doesNotThrow(() =>
      assertApiAuthorized(
        { server: { requireToken: false, token: 'secret' } },
        { headers: { authorization: 'Bearer secret' } },
        '0.0.0.0'
      )
    );
  });
});
