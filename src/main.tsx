import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, type AppEntry, type MockIdentityOption } from './app/App';
import { IndexedDbFrontendRepositories } from './app/repositories/localRepositories';
import { IndexedDbRuntimeStateStore } from './app/runtime/runtimeStateStore';
import {
  firstConfirmedEventScenario,
  joinByInvitationScenario,
  newOwnerScenario,
  SEEDED_IDS,
  twoActorLobbyScenario,
  type ScenarioManifest,
} from './app/runtime/scenarios';
import { createStatefulMockRuntime } from './app/runtime/statefulMockRuntime';
import './app/styles.css';

/** Test harness / local demo only — not a product query parameter. */
const SCENARIO_STORAGE_KEY = 'dwengine.scenarioId';

const params = new URLSearchParams(window.location.search);
const storageFromQuery = params.get('storage');
if (storageFromQuery) {
  window.sessionStorage.setItem('dw-storage', storageFromQuery);
}
const storageKey =
  storageFromQuery ?? window.sessionStorage.getItem('dw-storage') ?? 'local-browser';
const journey = window.localStorage.getItem('dw-journey') ?? params.get('journey');
const scenarioFromStorage = window.sessionStorage.getItem(SCENARIO_STORAGE_KEY);

const joinIdentities: MockIdentityOption[] = [
  { identityId: 'campaign-owner', displayName: 'Марта Лис', subtitle: 'Владелец кампании' },
  { identityId: 'invitee', displayName: 'Марина', subtitle: 'Приглашённый игрок' },
];

const createIdentities: MockIdentityOption[] = [
  { identityId: 'new-owner', displayName: 'Алексей', subtitle: 'Новый игрок' },
];

const sessionIdentities: MockIdentityOption[] = [
  { identityId: 'session-player', displayName: 'Алексей', subtitle: 'Игрок сессии' },
];

function resolveBootstrap(): {
  manifest: ScenarioManifest;
  entry: AppEntry;
  identities: MockIdentityOption[];
} {
  if (journey === 'two-actor-lobby') {
    return {
      manifest: twoActorLobbyScenario(),
      entry: { kind: 'create-campaign', identityId: 'new-owner' },
      identities: joinIdentities,
    };
  }
  if (journey === 'join-by-invitation') {
    return {
      manifest: joinByInvitationScenario(),
      entry: { kind: 'create-campaign', identityId: 'new-owner' },
      identities: joinIdentities,
    };
  }
  if (journey === 'first-confirmed-event' || scenarioFromStorage === 'first-confirmed-event') {
    return {
      manifest: firstConfirmedEventScenario(),
      entry: {
        kind: 'seeded-session',
        identityId: 'session-player',
        sessionId: SEEDED_IDS.sessionId,
      },
      identities: sessionIdentities,
    };
  }
  return {
    manifest: newOwnerScenario(),
    entry: { kind: 'create-campaign', identityId: 'new-owner' },
    identities: createIdentities,
  };
}

const { manifest, entry, identities } = resolveBootstrap();
const runtime = createStatefulMockRuntime({
  manifest,
  runId: storageKey,
  store: new IndexedDbRuntimeStateStore(`dwengine-mock-runtime-${storageKey}`),
  enableTestControl: Boolean(journey || storageFromQuery || scenarioFromStorage),
});
const repositories = new IndexedDbFrontendRepositories(`dwengine-frontend-${storageKey}`);

if (runtime.__testControl) {
  (window as Window & { __dwTestControl?: typeof runtime.__testControl }).__dwTestControl =
    runtime.__testControl;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      runtime={runtime}
      repositories={repositories}
      identities={identities}
      entry={entry}
    />
  </StrictMode>,
);
