import { validateCampaignDraft } from '../model/campaignDraft';
import type {
  CreateCampaignCommand,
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

function campaignIdFor(seed: number, commandId: string): string {
  const stablePart = commandId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `campaign-${seed}-${stablePart.replace(/^-|-$/g, '') || 'created'}`;
}

function validateManifest(manifest: NewOwnerScenarioManifest): void {
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported scenario schema: ${manifest.schemaVersion}`);
  }
  if (!Number.isInteger(manifest.seed) || Number.isNaN(Date.parse(manifest.virtualTime.startsAt))) {
    throw new Error('Scenario seed and virtual time must be deterministic');
  }
  if (!manifest.expectedCommands.includes('createCampaign')) {
    throw new Error('Scenario must declare the createCampaign command');
  }
  if (new Set(manifest.identities.map(({ identityId }) => identityId)).size !== manifest.identities.length) {
    throw new Error('Scenario identity ids must be unique');
  }
}

export function createStatefulMockRuntime({
  manifest,
  runId,
  store,
}: RuntimeOptions, execution?: RuntimeExecution): FrontendRuntime {
  validateManifest(manifest);

  const namespace = `${manifest.scenarioId}:v${manifest.schemaVersion}:${runId}`;
  const pendingCommands = new Map<string, Promise<CreateCampaignResult>>();
  const pendingConfirmations = new Map<string, Promise<CreateCampaignResult>>();
  const runtimeExecution: RuntimeExecution = execution ?? {
    schedule: (task) => queueMicrotask(() => void task()),
    record: () => undefined,
  };
  const record = (entry: RuntimeTraceEntry) => runtimeExecution.record({
    ...entry,
    occurredAt: manifest.virtualTime.startsAt,
  });

  async function readState(): Promise<RuntimeState> {
    const loaded = await store.load(namespace);
    return loaded
      ? { ...loaded, pendingCampaignCreations: loaded.pendingCampaignCreations ?? {} }
      : createEmptyRuntimeState(manifest.initialState.campaigns);
  }

  async function currentPlayer(state?: RuntimeState) {
    const resolvedState = state ?? (await readState());
    return resolvedState.currentPlayerId
      ? resolvedState.players[resolvedState.currentPlayerId] ?? null
      : null;
  }

  function scheduleConfirmation(
    command: CreateCampaignCommand,
    playerId: string,
  ): Promise<CreateCampaignResult> {
    let resolveConfirmation!: (result: CreateCampaignResult) => void;
    const confirmation = new Promise<CreateCampaignResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: CreateCampaignResult;
      if (manifest.faultRules.some(
        (rule) => rule.operation === 'createCampaign' && rule.outcome === 'rejected',
      )) {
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
        const campaignId = campaignIdFor(manifest.seed, command.commandId);
        confirmationState.position += 1;
        confirmationState.campaigns[campaignId] = {
          campaignId,
          name: command.payload.name.trim(),
          phase: 'preparation',
          ownerId: playerId,
          memberIds: [playerId],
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
      delete confirmationState.pendingCampaignCreations[command.commandId];
      record({
        operation: 'createCampaign',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingConfirmations.delete(command.commandId);
      resolveConfirmation(finalResult);
    });
    return confirmation;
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

        record({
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
            state.pendingCampaignCreations[command.commandId] = {
              command,
              playerId: player.playerId,
            };
            record({
              operation: 'createCampaign',
              commandId: command.commandId,
              outcome: 'accepted',
            });
            await store.save(namespace, state);

            scheduleConfirmation(command, player.playerId);
            pendingCommands.delete(command.commandId);
            resolveCommand(accepted);
            return;
          }

          const result = immediateResult!;
          state.commandResults[command.commandId] = result;
          record({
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
        const result = state.commandResults[commandId];
        const durablePending = state.pendingCampaignCreations[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleConfirmation(durablePending.command, durablePending.playerId);
        }
        return result ?? { kind: 'unknown' as const };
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
