import { validateCampaignDraft } from '../model/campaignDraft';
import type {
  CreateCampaignResult,
  FrontendRuntime,
  RuntimeTraceEntry,
  ScenarioControl,
} from './contracts';
import {
  createEmptyRuntimeState,
  type RuntimeState,
  type RuntimeStateStore,
} from './runtimeStateStore';
import type { NewOwnerScenarioManifest } from './scenarios';

type RuntimeOptions = {
  manifest: NewOwnerScenarioManifest;
  runId: string;
  store: RuntimeStateStore;
};

export type StatefulMockRuntime = FrontendRuntime & {
  scenario: ScenarioControl;
};

function campaignIdFor(commandId: string): string {
  const stablePart = commandId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `campaign-${stablePart.replace(/^-|-$/g, '') || 'created'}`;
}

export function createStatefulMockRuntime({
  manifest,
  runId,
  store,
}: RuntimeOptions): StatefulMockRuntime {
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported scenario schema: ${manifest.schemaVersion}`);
  }

  const namespace = `${manifest.scenarioId}:v${manifest.schemaVersion}:${runId}`;
  const trace: RuntimeTraceEntry[] = [];
  const pendingTasks: Array<() => Promise<void>> = [];
  const pendingCommands = new Map<string, Promise<CreateCampaignResult>>();

  async function runUntilIdle(): Promise<void> {
    while (pendingTasks.length > 0) {
      await pendingTasks.shift()?.();
    }
  }

  async function readState(): Promise<RuntimeState> {
    return (await store.load(namespace)) ?? createEmptyRuntimeState();
  }

  async function currentPlayer(state?: RuntimeState) {
    const resolvedState = state ?? (await readState());
    return resolvedState.currentPlayerId
      ? resolvedState.players[resolvedState.currentPlayerId] ?? null
      : null;
  }

  return {
    access: {
      getCurrentPlayer: () => currentPlayer(),
      async signInMock({ identityId }) {
        const identity = manifest.identities.find(
          (candidate) => candidate.identityId === identityId,
        );
        if (!identity) throw new Error('Unknown mock identity');

        const state = await readState();
        const player = {
          playerId: identity.playerId,
          displayName: identity.displayName,
        };
        state.players[player.playerId] = player;
        state.currentPlayerId = player.playerId;
        await store.save(namespace, state);
        return player;
      },
      async signOut() {
        const state = await readState();
        state.currentPlayerId = null;
        await store.save(namespace, state);
      },
    },
    campaigns: {
      async listCampaigns() {
        const state = await readState();
        const player = await currentPlayer(state);
        if (!player) return [];
        return Object.values(state.campaigns)
          .filter((campaign) => campaign.memberIds.includes(player.playerId))
          .map(({ campaignId, name, phase }) => ({ campaignId, name, phase }));
      },
      async createCampaign(command) {
        const savedState = await readState();
        const previous = savedState.commandResults[command.commandId];
        if (previous) return previous;
        const pending = pendingCommands.get(command.commandId);
        if (pending) return pending;

        trace.push({
          operation: 'createCampaign',
          commandId: command.commandId,
          outcome: 'requested',
        });
        let resolveCommand!: (result: CreateCampaignResult) => void;
        const commandResult = new Promise<CreateCampaignResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingCommands.set(command.commandId, commandResult);
        pendingTasks.push(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          let result: CreateCampaignResult;

          const issues = validateCampaignDraft(command.payload);
          if (!player) {
            result = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'access.sign-in-required',
                category: 'authorization',
                retry: 'never',
              },
            };
          } else if (Object.keys(issues).length > 0) {
            result = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'campaign.create.validation',
                category: 'validation',
                retry: 'never',
                fieldIssues: Object.keys(issues).map((path) => ({
                  path,
                  code: `campaign.${path}.invalid`,
                })),
              },
            };
          } else if (manifest.createCampaign === 'rejected') {
            result = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'campaign.create.unavailable',
                category: 'dependency',
                retry: 'manual',
              },
            };
          } else {
            const campaignId = campaignIdFor(command.commandId);
            state.position += 1;
            state.campaigns[campaignId] = {
              campaignId,
              name: command.payload.name.trim(),
              phase: 'preparation',
              ownerId: player.playerId,
              memberIds: [player.playerId],
              maxPlayers: command.payload.maxPlayers,
              rulesVersion: command.payload.rulesVersion,
              tone: command.payload.tone.trim(),
              contentLimits: command.payload.contentLimits.trim(),
              initialSituation: command.payload.initialSituation.trim(),
              capabilities: {
                canCreateCharacter: true,
                canManageInvitations: true,
              },
            };
            result = {
              kind: 'confirmed',
              commandId: command.commandId,
              campaignId,
              eventIds: [`event-campaign-created-${state.position}`],
              position: String(state.position),
            };
          }

          state.commandResults[command.commandId] = result;
          trace.push({
            operation: 'createCampaign',
            commandId: command.commandId,
            outcome: result.kind,
          });
          await store.save(namespace, state);
          pendingCommands.delete(command.commandId);
          resolveCommand(result);
        });
        if (manifest.autoRunCommands) queueMicrotask(() => void runUntilIdle());
        return commandResult;
      },
    },
    campaignCenter: {
      async getCampaignCenter(campaignId) {
        const state = await readState();
        const player = await currentPlayer(state);
        const campaign = state.campaigns[campaignId];
        if (!campaign || !player || !campaign.memberIds.includes(player.playerId)) {
          throw new Error('Campaign not found');
        }
        return campaign;
      },
    },
    navigation: {
      async getCanonicalRoute() {
        const state = await readState();
        const player = await currentPlayer(state);
        if (!player) return '/';
        const campaign = Object.values(state.campaigns).find((candidate) =>
          candidate.memberIds.includes(player.playerId),
        );
        return campaign ? `/campaigns/${campaign.campaignId}` : '/';
      },
    },
    scenario: {
      getTrace: () => structuredClone(trace),
      runUntilIdle,
      assertSatisfied() {
        for (const expected of manifest.expectedCommands) {
          if (!trace.some((entry) => entry.operation === expected)) {
            throw new Error(`Expected command was not used: ${expected}`);
          }
        }
      },
    },
  };
}
