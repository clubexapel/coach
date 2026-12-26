import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { build } from 'wxt';

// Brave keeps the unpacked folder as the extension's identity. Keep that
// folder usable without Vite, including after Ctrl+C in a hot reload session.
const marker = '.wxt-dev.pid';
function devIsRunning() {
  if (!existsSync(marker)) return false;
  const pid = Number(readFileSync(marker, 'utf8'));
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function buildOffline() {
  await build({ outDirTemplate: '{{browser}}-mv{{manifestVersion}}-dev' });
}

if (process.argv[2] === 'dev') {
  if (devIsRunning()) throw new Error('XC hot reload is already running.');
  writeFileSync(marker, String(process.pid));
  try {
    const child = Bun.spawn([process.execPath, '--bun', 'wxt', ...process.argv.slice(3)], {
      stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
    });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(signal, () => child.kill(signal));
    }
    const code = await child.exited;
    if (!child.signalCode) process.exitCode = code;
  } finally {
    unlinkSync(marker);
    await buildOffline();
  }
} else {
  await build();
  if (!devIsRunning()) await buildOffline();
}
