#!/usr/bin/env node
// Seeds development data into each service database (idempotent).
import { spawnSync } from 'node:child_process';
import { SERVICES, loadEnv, serviceEnv } from './env.mjs';

const env = loadEnv();
for (const name of ['auth', 'account', 'hiring']) {
  const s = SERVICES.find((x) => x.name === name);
  console.log(`\n── seeding ${name}`);
  const r = spawnSync('npx', ['tsx', '--conditions=development', 'src/seed.ts'], { cwd: s.dir, env: serviceEnv(env, s), stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
