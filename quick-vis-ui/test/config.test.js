import { describe, it } from 'node:test';
import assert from 'node:assert';
import { loadConfig } from '../src/config.js';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('loadConfig', () => {
  it('throws if file missing', () => {
    assert.throws(() => loadConfig('/nonexistent/quick-vis-ui.config.json'));
  });
  it('parses valid config and resolves relative paths', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qvu-'));
    const cfgPath = path.join(dir, 'quick-vis-ui.config.json');
    const coll = path.join(dir, 'c.json');
    fs.writeFileSync(coll, '{}');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        server: { host: '127.0.0.1', port: 3999, requireToken: false },
        runnerDir: './runner',
        runners: [
          {
            id: 'a',
            label: 'A',
            type: 'quick_vis_newman',
            collection: './c.json',
            envTemplate: './e.json',
            reportDir: './out',
          },
        ],
      })
    );
    fs.mkdirSync(path.join(dir, 'runner'));
    fs.writeFileSync(path.join(dir, 'e.json'), '{"values":[]}');

    const c = loadConfig(cfgPath);
    assert.strictEqual(c.runners[0].collectionResolved, path.join(dir, 'c.json'));
    assert.strictEqual(c.runners[0].envTemplateResolved, path.join(dir, 'e.json'));
    assert.strictEqual(c.runners[0].reportDirResolved, path.join(dir, 'out'));
    assert.strictEqual(c.runnerDirResolved, path.join(dir, 'runner'));
  });
});
