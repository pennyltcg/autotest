import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { tryAcquireRun, releaseRun } from '../src/run-state.js';

beforeEach(() => releaseRun());

describe('run-state', () => {
  it('second acquire fails', () => {
    assert.strictEqual(tryAcquireRun(), true);
    assert.strictEqual(tryAcquireRun(), false);
    releaseRun();
    assert.strictEqual(tryAcquireRun(), true);
    releaseRun();
  });
});
