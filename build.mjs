#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = join(root, 'dist');

// Copy only the active self-hosted game build (excluding legacy upstream root snapshots and video clips)
const entries = [
  'index.html',
  'LICENSE',
  'src',
  'assets'
];

// Validate all inputs before touching the existing dist/
for (const entry of entries) {
  if (!existsSync(join(root, entry))) {
    throw new Error(`Missing required build entry: ${entry}`);
  }
}

if (existsSync(dist)) {
  rmSync(dist, { recursive: true, force: true });
}
mkdirSync(dist, { recursive: true });

for (const entry of entries) {
  cpSync(join(root, entry), join(dist, entry), { recursive: true });
}

function totalSize(dir) {
  let bytes = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    bytes += st.isDirectory() ? totalSize(p) : st.size;
  }
  return bytes;
}

const kb = (totalSize(dist) / 1024).toFixed(1);
console.log(`Built dist/ successfully (${kb} KB).`);
