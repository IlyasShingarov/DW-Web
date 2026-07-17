import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, type MockIdentityOption } from './app/App';
import { IndexedDbFrontendRepositories } from './app/repositories/localRepositories';
import { IndexedDbRuntimeStateStore } from './app/runtime/runtimeStateStore';
import {
  joinByInvitationScenario,
  newOwnerScenario,
  twoActorLobbyScenario,
} from './app/runtime/scenarios';
import { createStatefulMockRuntime } from './app/runtime/statefulMockRuntime';
import './app/styles.css';

const params = new URLSearchParams(window.location.search);
const storageFromQuery = params.get('storage');
if (storageFromQuery) {
  window.sessionStorage.setItem('dw-storage', storageFromQuery);
}
const storageKey =
  storageFromQuery ?? window.sessionStorage.getItem('dw-storage') ?? 'local-browser';
const journey = window.localStorage.getItem('dw-journey') ?? params.get('journey');

const joinIdentities: MockIdentityOption[] = [
  { identityId: 'campaign-owner', displayName: 'Марта Лис', subtitle: 'Владелец кампании' },
  { identityId: 'invitee', displayName: 'Марина', subtitle: 'Приглашённый игрок' },
];

const createIdentities: MockIdentityOption[] = [
  { identityId: 'new-owner', displayName: 'Алексей', subtitle: 'Новый игрок' },
];

const usingLobbyJourney = journey === 'two-actor-lobby';
const usingJoinJourney = journey === 'join-by-invitation';
const manifest = usingLobbyJourney
  ? twoActorLobbyScenario()
  : usingJoinJourney
    ? joinByInvitationScenario()
    : newOwnerScenario();
const identities = usingLobbyJourney || usingJoinJourney ? joinIdentities : createIdentities;

const runtime = createStatefulMockRuntime({
  manifest,
  runId: storageKey,
  store: new IndexedDbRuntimeStateStore(`dwengine-mock-runtime-${storageKey}`),
});
const repositories = new IndexedDbFrontendRepositories(`dwengine-frontend-${storageKey}`);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App runtime={runtime} repositories={repositories} identities={identities} />
  </StrictMode>,
);
