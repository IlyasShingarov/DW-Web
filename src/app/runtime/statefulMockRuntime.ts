import { validateCampaignDraft } from '../model/campaignDraft';
import type {
  CreateCampaignResult,
  FrontendRuntime,
  RuntimeTraceEntry,
} from './contracts';
import {
  createEmptyRuntimeState,
  type RuntimeState,
  type RuntimeStateStore,
} from './runtimeStateStore';
import type { NewOwnerScenarioManifest } from './scenarios';

export type RuntimeOptions = {
  manifest: NewOwnerScenarioManifest;
  runId: string;
  store: RuntimeStateStore;
};

export type RuntimeExecution = {
  schedule(task: () => Promise<void>): void;
  record(entry: RuntimeTraceEntry): void;
};

function campaignIdFor(commandId: string): string {
  const stablePart = commandId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `campaign-${stablePart.replace(/^-|-$/g, '') || 'created'}`;
}

export function createStatefulMockRuntime({
  manifest,
  runId,
  store,
}: RuntimeOptions, execution?: RuntimeExecution): FrontendRuntime {
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported scenario schema: ${manifest.schemaVersion}`);
  }

  const namespace = `${manifest.scenarioId}:v${manifest.schemaVersion}:${runId}`;
  const pendingCommands = new Map<string, Promise<CreateCampaignResult>>();
  const pendingConfirmations = new Map<string, Promise<CreateCampaignResult>>();
  const runtimeExecution: RuntimeExecution = execution ?? {
    schedule: (task) => queueMicrotask(() => void task()),
    record: () => undefined,
  };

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

        runtimeExecution.record({
          operation: 'createCampaign',
          commandId: command.commandId,
          outcome: 'requested',
        });
        let resolveCommand!: (result: CreateCampaignResult) => void;
        const commandResult = new Promise<CreateCampaignResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingCommands.set(command.commandId, commandResult);
        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          let immediateResult: CreateCampaignResult | null = null;

          const issues = validateCampaignDraft(command.payload);
          if (!player) {
            immediateResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'access.sign-in-required',
                category: 'authorization',
                retry: 'never',
              },
            };
          } else if (Object.keys(issues).length > 0) {
            immediateResult = {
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
          } else {
            const accepted: CreateCampaignResult = {
              kind: 'accepted',
              commandId: command.commandId,
            };
            state.commandResults[command.commandId] = accepted;
            runtimeExecution.record({
              operation: 'createCampaign',
              commandId: command.commandId,
              outcome: 'accepted',
            });
            await store.save(namespace, state);

            let resolveConfirmation!: (result: CreateCampaignResult) => void;
            const confirmation = new Promise<CreateCampaignResult>((resolve) => {
              resolveConfirmation = resolve;
            });
            pendingConfirmations.set(command.commandId, confirmation);
            runtimeExecution.schedule(async () => {
              const confirmationState = await readState();
              let finalResult: CreateCampaignResult;
              if (manifest.createCampaign === 'rejected') {
                finalResult = {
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
                confirmationState.position += 1;
                confirmationState.campaigns[campaignId] = {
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
                finalResult = {
                  kind: 'confirmed',
                  commandId: command.commandId,
                  campaignId,
                  eventIds: [`event-campaign-created-${confirmationState.position}`],
                  position: String(confirmationState.position),
                };
              }
              confirmationState.commandResults[command.commandId] = finalResult;
              runtimeExecution.record({
                operation: 'createCampaign',
                commandId: command.commandId,
                outcome: finalResult.kind,
              });
              await store.save(namespace, confirmationState);
              pendingConfirmations.delete(command.commandId);
              resolveConfirmation(finalResult);
            });
            pendingCommands.delete(command.commandId);
            resolveCommand(accepted);
            return;
          }

          const result = immediateResult!;
          state.commandResults[command.commandId] = result;
          runtimeExecution.record({
            operation: 'createCampaign',
            commandId: command.commandId,
            outcome: result.kind,
          });
          await store.save(namespace, state);
          pendingCommands.delete(command.commandId);
          resolveCommand(result);
        });
        return commandResult;
      },
      async lookupCommand(commandId) {
        const pending = pendingConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        return state.commandResults[commandId] ?? { kind: 'unknown' as const };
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
  };
}
