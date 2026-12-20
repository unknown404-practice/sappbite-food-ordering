import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binRunner = resolve(rootDir, 'scripts', 'bin.mjs');
const isWindows = process.platform === 'win32';

function runStep(cwd, toolArgs) {
  return new Promise((resolveStep, rejectStep) => {
    const child = spawn(process.execPath, [binRunner, ...toolArgs], {
      cwd,
      stdio: 'inherit',
    });
    child.on('error', rejectStep);
    child.on('exit', (code, signal) => {
      if (code === 0) {
        resolveStep();
      } else {
        const reason = signal ? `signal ${signal}` : `code ${code ?? 'unknown'}`;
        rejectStep(new Error(`Command "${toolArgs.join(' ')}" exited with ${reason}`));
      }
    });
  });
}

try {
  await runStep(resolve(rootDir, 'packages', 'contracts'), [
    'typescript:tsc',
    '-p',
    'tsconfig.build.json',
  ]);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const services = [
  {
    name: '@sappbite/api',
    cwd: resolve(rootDir, 'apps', 'api'),
    args: ['tsx', 'watch', 'src/server.ts'],
  },
  {
    name: '@sappbite/storefront',
    cwd: resolve(rootDir, 'apps', 'storefront'),
    args: ['vite', '--port', '5174', '--strictPort'],
  },
  {
    name: '@sappbite/admin',
    cwd: resolve(rootDir, 'apps', 'admin'),
    args: ['vite', '--port', '5175', '--strictPort'],
  },
];

const children = services.map((service) =>
  spawn(process.execPath, [binRunner, ...service.args], {
    cwd: service.cwd,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    detached: !isWindows,
  }),
);

let shuttingDown = false;
let forceExitTimer;
const spawnFailed = new Set();

function terminateTree(child, signal = 'SIGTERM') {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  if (child.connected) {
    try {
      child.send('sappbite:shutdown');
    } catch {
      // Fall through to signal/tree termination.
    }
  }

  if (isWindows) {
    const result = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
    if (result.status === 0) {
      return;
    }
    try {
      child.kill(signal);
    } catch {
      // Child already exited.
    }
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Child already exited.
    }
  }
}

function maybeFinishShutdown() {
  if (!shuttingDown) {
    return;
  }
  const anyRunning = children.some(
    (child) => !spawnFailed.has(child) && child.exitCode === null && child.signalCode === null,
  );
  if (!anyRunning) {
    if (forceExitTimer) {
      clearTimeout(forceExitTimer);
      forceExitTimer = undefined;
    }
    process.exit(process.exitCode ?? 0);
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  process.exitCode = exitCode;

  for (const child of children) {
    terminateTree(child, 'SIGTERM');
  }

  forceExitTimer = setTimeout(() => {
    if (!isWindows) {
      for (const child of children) {
        terminateTree(child, 'SIGKILL');
      }
    }
    process.exit(exitCode);
  }, 5_000);
  maybeFinishShutdown();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const [index, child] of children.entries()) {
  const serviceName = services[index]?.name ?? 'service';
  child.on('error', (error) => {
    spawnFailed.add(child);
    console.error(`Failed to start ${serviceName}:`, error);
    if (shuttingDown) {
      maybeFinishShutdown();
      return;
    }
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (shuttingDown) {
      maybeFinishShutdown();
      return;
    }
    const reason = signal ? `signal ${signal}` : `code ${code ?? 'unknown'}`;
    console.error(`${serviceName} exited unexpectedly with ${reason}`);
    shutdown(code && code !== 0 ? code : 1);
  });
}
