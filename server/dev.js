import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';

const api = spawn('node', ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT || '3001' },
});

const vite = spawn(isWin ? 'npx.cmd' : 'npx', ['vite', '--port', '5173'], {
  stdio: 'inherit',
  shell: isWin,
});

function shutdown() {
  api.kill();
  vite.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
