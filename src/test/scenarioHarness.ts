import type {
  FrontendRuntime,
  RuntimeTraceEntry,
} from '../app/runtime/contracts';
import {
  createStatefulMockRuntime,
  type RuntimeOptions,
} from '../app/runtime/statefulMockRuntime';

export type ScenarioHarness = {
  runtime: FrontendRuntime;
  control: {
    getTrace(): RuntimeTraceEntry[];
    runNext(): Promise<void>;
    runUntilIdle(): Promise<void>;
    assertSatisfied(): void;
  };
};

export function createScenarioHarness(options: RuntimeOptions): ScenarioHarness {
  const tasks: Array<() => Promise<void>> = [];
  const trace: RuntimeTraceEntry[] = [];
  const runtime = createStatefulMockRuntime(options, {
    schedule: (task) => tasks.push(task),
    record: (entry) => trace.push(entry),
  });

  return {
    runtime,
    control: {
      getTrace: () => structuredClone(trace),
      async runNext() {
        await tasks.shift()?.();
      },
      async runUntilIdle() {
        while (tasks.length > 0) await tasks.shift()?.();
      },
      assertSatisfied() {
        for (const expected of options.manifest.expectedCommands) {
          if (!trace.some((entry) => entry.operation === expected)) {
            throw new Error(`Expected command was not used: ${expected}`);
          }
        }
        const checkpoints = options.manifest.expectedCheckpoints as string[];
        if (
          checkpoints.includes('campaign-created') &&
          !trace.some(
            (entry) => entry.operation === 'createCampaign' && entry.outcome === 'confirmed',
          )
        ) {
          throw new Error('Expected checkpoint was not reached: campaign-created');
        }
        if (
          checkpoints.includes('player-joined') &&
          !trace.some(
            (entry) => entry.operation === 'joinCampaign' && entry.outcome === 'confirmed',
          )
        ) {
          throw new Error('Expected checkpoint was not reached: player-joined');
        }
        if (
          checkpoints.includes('character-completed') &&
          !trace.some(
            (entry) => entry.operation === 'completeCharacter' && entry.outcome === 'confirmed',
          )
        ) {
          throw new Error('Expected checkpoint was not reached: character-completed');
        }
        if (
          checkpoints.includes('session-started') &&
          !trace.some(
            (entry) => entry.operation === 'startSession' && entry.outcome === 'confirmed',
          )
        ) {
          throw new Error('Expected checkpoint was not reached: session-started');
        }
        if (
          checkpoints.includes('intent-confirmed') &&
          !trace.some(
            (entry) => entry.operation === 'submitIntent' && entry.outcome === 'confirmed',
          )
        ) {
          throw new Error('Expected checkpoint was not reached: intent-confirmed');
        }
      },
    },
  };
}
