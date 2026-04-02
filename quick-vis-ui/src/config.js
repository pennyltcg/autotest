import fs from 'fs';
import path from 'path';

export function loadConfig(configPath) {
  const abs = path.resolve(configPath);
  const raw = fs.readFileSync(abs, 'utf8');
  const j = JSON.parse(raw);
  const base = path.dirname(abs);
  if (!j.server?.port) throw new Error('config.server.port required');
  const runnerDir = j.runnerDir || './';
  return {
    configPath: abs,
    server: {
      host: j.server.host ?? '127.0.0.1',
      port: j.server.port,
      requireToken: Boolean(j.server.requireToken),
      token: process.env.QUICK_VIS_UI_TOKEN || j.server.token || '',
    },
    runnerDirResolved: path.resolve(base, runnerDir),
    runners: (j.runners || []).map((r) => ({
      ...r,
      collectionResolved: r.collection ? path.resolve(base, r.collection) : null,
      envTemplateResolved: r.envTemplate ? path.resolve(base, r.envTemplate) : null,
      reportDirResolved: r.reportDir ? path.resolve(base, r.reportDir) : null,
      cwdResolved: r.cwd ? path.resolve(base, r.cwd) : base,
    })),
  };
}
