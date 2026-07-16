import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { IndexedDbRuntimeStateStore } from './app/runtime/runtimeStateStore';
import { newOwnerScenario } from './app/runtime/scenarios';
import { createStatefulMockRuntime } from './app/runtime/statefulMockRuntime';
import './app/styles.css';

declare global {
  interface Window {
    __DW_TEST_RUN_ID__?: string;
    __DW_SCENARIO_CONTROL__?: ReturnType<typeof createStatefulMockRuntime>['scenario'];
  }
}

const runtime = createStatefulMockRuntime({
  manifest: newOwnerScenario(),
  runId: window.__DW_TEST_RUN_ID__ ?? 'local-browser',
  store: new IndexedDbRuntimeStateStore(),
});

if (window.__DW_TEST_RUN_ID__) {
  window.__DW_SCENARIO_CONTROL__ = runtime.scenario;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App runtime={runtime} /></StrictMode>,
);
