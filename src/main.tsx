import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, type AppEntry } from './app/App';
import { IndexedDbFrontendRepositories } from './app/repositories/localRepositories';
import { IndexedDbRuntimeStateStore } from './app/runtime/runtimeStateStore';
import {
  firstConfirmedEventScenario,
  newOwnerScenario,
  SEEDED_IDS,
  type ScenarioManifest,
} from './app/runtime/scenarios';
import { createStatefulMockRuntime } from './app/runtime/statefulMockRuntime';
import './app/styles.css';

/** Test harness / local demo only — not a product query parameter. */
const SCENARIO_STORAGE_KEY = 'dwengine.scenarioId';

function resolveScenario(): { manifest: ScenarioManifest; entry: AppEntry } {
  const scenarioId = window.sessionStorage.getItem(SCENARIO_STORAGE_KEY) ?? 'new-owner-campaign';

  if (scenarioId === 'first-confirmed-event') {
    return {
      manifest: firstConfirmedEventScenario(),
      entry: {
        kind: 'seeded-session',
        identityId: 'session-player',
        sessionId: SEEDED_IDS.sessionId,
      },
    };
  }

  return {
    manifest: newOwnerScenario(),
    entry: { kind: 'create-campaign', identityId: 'new-owner' },
  };
}

const { manifest, entry } = resolveScenario();
const runtime = createStatefulMockRuntime({
  manifest,
  runId: 'local-browser',
  store: new IndexedDbRuntimeStateStore(),
});
const repositories = new IndexedDbFrontendRepositories();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App runtime={runtime} repositories={repositories} entry={entry} />
  </StrictMode>,
);
