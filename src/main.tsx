import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { IndexedDbFrontendRepositories } from './app/repositories/localRepositories';
import { IndexedDbRuntimeStateStore } from './app/runtime/runtimeStateStore';
import { newOwnerScenario } from './app/runtime/scenarios';
import { createStatefulMockRuntime } from './app/runtime/statefulMockRuntime';
import './app/styles.css';

const runtime = createStatefulMockRuntime({
  manifest: newOwnerScenario(),
  runId: 'local-browser',
  store: new IndexedDbRuntimeStateStore(),
});
const repositories = new IndexedDbFrontendRepositories();

createRoot(document.getElementById('root')!).render(
  <StrictMode><App runtime={runtime} repositories={repositories} /></StrictMode>,
);
