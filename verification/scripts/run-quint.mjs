import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureQuintEvaluator } from './ensure-quint-evaluator.mjs';

const quintDir = join(process.cwd(), 'verification', 'quint');
const specs = readdirSync(quintDir).filter((f) => f.endsWith('.qnt')).sort();
const mode = process.argv.includes('--verify') ? 'verify' : 'run';

if (mode === 'run') {
  await ensureQuintEvaluator();
}

let failed = 0;
for (const file of specs) {
  const rel = join('verification', 'quint', file);
  console.log(`\n=== ${file} (typecheck) ===`);
  const tc = spawnSync('npx', ['quint', 'typecheck', rel], { stdio: 'inherit', shell: true });
  if (tc.status !== 0) {
    failed += 1;
    continue;
  }

  console.log(`=== ${file} (${mode}) ===`);
  const args = mode === 'verify'
    ? ['quint', 'verify', rel, '--max-steps=4', '--invariant=allInvariants']
    : ['quint', 'run', rel, '--max-samples=2000', '--max-steps=12', '--invariant=allInvariants', '--seed=42'];
  const res = spawnSync('npx', args, { stdio: 'inherit', shell: true });
  if (res.status !== 0) failed += 1;
}

if (failed > 0) {
  console.error(`\n${failed} Quint spec(s) failed.`);
  process.exit(1);
}
console.log(`\nAll ${specs.length} Quint specs passed (${mode}).`);
