import { spawn } from 'child_process';
import path from 'path';

export function spawnQuickVisNewman(runnerDir, collection, envFile, reportDir) {
  const script = path.join(runnerDir, 'run-with-screenshot.js');
  return spawn(process.execPath, [script, collection, envFile, reportDir], {
    cwd: runnerDir,
    shell: false,
    env: process.env,
  });
}
