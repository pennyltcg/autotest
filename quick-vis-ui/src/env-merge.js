import fs from 'fs';
import os from 'os';
import path from 'path';

export function mergeEnvValues(postmanEnv, overrides) {
  const values = Array.isArray(postmanEnv.values) ? [...postmanEnv.values] : [];
  const map = new Map(values.map((v) => [v.key, { ...v }]));
  for (const [k, val] of Object.entries(overrides || {})) {
    if (map.has(k)) map.get(k).value = String(val);
    else map.set(k, { key: k, value: String(val), enabled: true, type: 'default' });
  }
  return {
    id: postmanEnv.id,
    name: postmanEnv.name,
    _postman_variable_scope: postmanEnv._postman_variable_scope,
    values: [...map.values()],
  };
}

function sensitiveKey(k) {
  return /password|token|secret/i.test(k);
}

export function maskSummary(flat) {
  const o = {};
  for (const [k, v] of Object.entries(flat)) {
    o[k] = sensitiveKey(k) ? '***' : v;
  }
  return o;
}

export function writeTempEnvFile(postmanEnv, runId) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `qvu-env-${runId}-`));
  const p = path.join(dir, 'env.json');
  fs.writeFileSync(p, JSON.stringify(postmanEnv, null, 2), 'utf8');
  return p;
}
