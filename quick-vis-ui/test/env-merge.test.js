import { describe, it } from 'node:test';
import assert from 'node:assert';
import { mergeEnvValues, maskSummary, writeTempEnvFile } from '../src/env-merge.js';
import fs from 'fs';
import path from 'path';

describe('env-merge', () => {
  it('mergeEnvValues applies overrides by key', () => {
    const base = { values: [{ key: 'vendor', value: 'a', enabled: true }] };
    const out = mergeEnvValues(base, { vendor: 'b' });
    assert.strictEqual(out.values.find((v) => v.key === 'vendor').value, 'b');
  });
  it('maskSummary masks sensitive keys', () => {
    const s = maskSummary({ password: 'x', vendor: 'v' });
    assert.strictEqual(s.password, '***');
    assert.strictEqual(s.vendor, 'v');
  });
  it('writeTempEnvFile writes valid JSON', () => {
    const p = writeTempEnvFile(
      { values: [{ key: 'k', value: 'v', enabled: true }] },
      'run-1'
    );
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.ok(j.values);
    fs.unlinkSync(p);
    fs.rmdirSync(path.dirname(p));
  });
});
