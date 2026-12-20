import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const npmExecPath = process.env.npm_execpath;

function spawnNpm(args) {
  if (npmExecPath) {
    return spawn(process.execPath, [npmExecPath, ...args], { stdio: 'inherit' });
  }
  return spawn(isWindows ? 'npm.cmd' : 'npm', args, {
    stdio: 'inherit',
    shell: isWindows,
  });
}

function runStep(args) {
  return new Promise((resolve, reject) => {
    const child = spawnNpm(args);
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command "npm ${args.join(' ')}" exited with code ${code ?? 'unknown'}`));
      }
    });
  });
}

await runStep(['run', 'build', '-w', '@sappbite/contracts']);

const workspaces = ['@sappbite/api', '@sappbite/storefront', '@sappbite/admin'];
const children = workspaces.map((workspace) => spawnNpm(['run', 'dev', '-w', workspace]));

let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed && child.exitCode === null) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const [index, child] of children.entries()) {
  const workspace = workspaces[index] ?? 'workspace';
  child.on('error', (error) => {
    console.error(`Failed to start ${workspace}:`, error);
    shutdown(1);
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code !== null && code !== 0) {
      console.error(`${workspace} exited with code ${code}`);
      shutdown(code);
    }
  });
}
