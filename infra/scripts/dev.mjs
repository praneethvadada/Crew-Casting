#!/usr/bin/env node
// Runs every backend service with hot reload plus the web app, with prefixed logs.
import { spawn } from 'node:child_process';
import { SERVICES, loadEnv, serviceEnv } from './env.mjs';

const env = loadEnv();
const only = process.argv.slice(2);
const children = [];

function start(name, cwd, args, childEnv, color) {
  const p = spawn('npx', args, { cwd, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `\x1b[${color}m${name.padEnd(8)}\x1b[0m│ `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) out.write(tag + l + '\n');
    });
  };
  pipe(p.stdout, process.stdout);
  pipe(p.stderr, process.stderr);
  p.on('exit', (code) => process.stdout.write(`${tag}exited (${code})\n`));
  children.push(p);
}

for (const s of SERVICES) {
  if (only.length && !only.includes(s.name)) continue;
  start(s.name, s.dir, ['tsx', 'watch', '--conditions=development', 'src/index.ts'], serviceEnv(env, s), s.color);
}
if (!only.length || only.includes('web')) start('web', 'apps/web', ['vite', '--port', '5173'], { ...process.env, VITE_API_URL: '' }, 97);

const stop = () => { for (const c of children) c.kill('SIGTERM'); setTimeout(() => process.exit(0), 1500); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
