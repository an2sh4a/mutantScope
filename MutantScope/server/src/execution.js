import { spawn } from 'node:child_process';
import path from 'node:path';
import { config } from './config.js';

export function executeInRestrictedContainer(workspace, command, timeoutMs = config.mutantTimeoutMs) {
  const mountPath = path.resolve(workspace).replaceAll('\\', '/');
  const args = [
    'run', '--rm', '--network', 'none', '--cpus', '1', '--memory', '256m', '--pids-limit', '64',
    '-v', `${mountPath}:/workspace:rw`, '-w', '/workspace', config.dockerImage, ...command,
  ];
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('docker', args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => { if (!child.killed) child.kill('SIGKILL'); }, 1000).unref();
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { stdout = `${stdout}${chunk}`.slice(-1_000_000); });
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk}`.slice(-1_000_000); });
    child.on('error', (error) => {
      clearTimeout(limit);
      resolve({ exitCode: null, durationMs: Date.now() - started, stdout, stderr: `${stderr}${error.message}`, timedOut, spawnError: true });
    });
    child.on('close', (exitCode) => {
      clearTimeout(limit);
      resolve({ exitCode, durationMs: Date.now() - started, stdout, stderr, timedOut, spawnError: false });
    });
  });
}
