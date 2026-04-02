import { spawn } from 'child_process';

export function spawnCommand(command, cwd) {
  if (!Array.isArray(command) || command.length < 1) {
    throw new Error('runner.command must be a non-empty argv array');
  }
  return spawn(command[0], command.slice(1), {
    cwd,
    shell: false,
    env: process.env,
  });
}
