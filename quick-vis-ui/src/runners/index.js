import { spawnQuickVisNewman } from './quick-vis-newman.js';
import { spawnCommand } from './command-runner.js';

/**
 * @param {import('../config.js').loadConfig} config - loaded config (for runnerDirResolved)
 * @param runner - single runner entry from config
 * @param {{ collection: string, envFile: string, reportDir: string }} paths
 */
export function startRunner(config, runner, paths) {
  if (runner.type === 'quick_vis_newman') {
    return spawnQuickVisNewman(
      config.runnerDirResolved,
      paths.collection,
      paths.envFile,
      paths.reportDir
    );
  }
  if (runner.type === 'command') {
    return spawnCommand(runner.command, runner.cwdResolved || process.cwd());
  }
  throw new Error(`Unknown runner type: ${runner.type}`);
}
