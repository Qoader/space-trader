import { readFileSync } from 'node:fs';

const wanted = readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim();
const actual = process.versions.node.split('.')[0];
if (actual !== wanted) {
  console.error(
    `Node ${wanted} is required (found ${process.versions.node}). Run: nvm use ${wanted}`
  );
  process.exit(1);
}
