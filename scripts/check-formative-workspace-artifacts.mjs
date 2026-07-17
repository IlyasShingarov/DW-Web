import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const artifactPath = resolve('docs/formative-workspace-check.md');
const artifact = readFileSync(artifactPath, 'utf8');

const requiredFragments = [
  ['issue #28 source', 'issue #28'],
  ['smoke build command', 'npm run build'],
  ['workspace journey smoke', 'npm run test:journey -- workspace-presets.spec.ts'],
  ['central history preset', 'центральной истории'],
  ['right history preset', 'истории справа'],
  ['per-preset checklist', '## Per-preset checklist'],
  ['same checklist in both presets', 'один и тот же checklist в обоих пресетах'],
  ['repeat checklist after preset switch', 'тот же checklist повторно'],
  ['Footer-launcher task', 'Footer-launcher'],
  ['reset task', 'reset'],
  ['keyboard fallback task', 'keyboard fallback'],
  ['no drag-and-drop fallback', 'без drag-and-drop'],
  ['observations section', '## Что наблюдать'],
  ['observation/interpretation split', 'Interpretation:'],
  ['severity S0', '`S0`'],
  ['severity S1', '`S1`'],
  ['severity S2', '`S2`'],
  ['severity S3', '`S3`'],
  ['follow-up issue links', 'Follow-up issues:'],
  ['gate remains open', 'Issue #28 остаётся открытым'],
  ['critical composition decision', 'критическому непониманию основной композиции'],
];

const missing = requiredFragments
  .filter(([, fragment]) => !artifact.includes(fragment))
  .map(([name]) => name);

if (missing.length > 0) {
  console.error(`Formative workspace artifact is incomplete: ${missing.join(', ')}`);
  process.exit(1);
}

console.log(`Formative workspace artifact is ready: ${artifactPath}`);
