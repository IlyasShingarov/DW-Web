import { validateCampaignDraft } from '../model/campaignDraft';
import type {
  CreateCampaignCommand,
  CreateCampaignResult,
  FrontendRuntime,
  RuntimeTraceEntry,
  SubmitSessionIntentCommand,
  SubmitSessionIntentResult,
} from './contracts';
import {
  createEmptyRuntimeState,
  type RuntimeState,
  type RuntimeStateStore,
} from './runtimeStateStore';
import type { ScenarioManifest } from './scenarios';

export type RuntimeOptions = {
  manifest: ScenarioManifest;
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

function validateManifest(manifest: ScenarioManifest): void {
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported scenario schema: ${manifest.schemaVersion}`);
  }
  if (!Number.isInteger(manifest.seed) || Number.isNaN(Date.parse(manifest.virtualTime.startsAt))) {
    throw new Error('Scenario seed and virtual time must be deterministic');
  }
  if (manifest.scenarioId === 'new-owner-campaign') {
    if (!manifest.expectedCommands.includes('createCampaign')) {
      throw new Error('Scenario must declare the createCampaign command');
    }
  } else if (!manifest.expectedCommands.includes('submitIntent')) {
    throw new Error('Scenario must declare the submitIntent command');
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
  const pendingCampaignCommands = new Map<string, Promise<CreateCampaignResult>>();
  const pendingCampaignConfirmations = new Map<string, Promise<CreateCampaignResult>>();
  const pendingIntentCommands = new Map<string, Promise<SubmitSessionIntentResult>>();
  const pendingIntentConfirmations = new Map<string, Promise<SubmitSessionIntentResult>>();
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
    if (loaded) {
      return {
        ...loaded,
        sessions: loaded.sessions ?? {},
        events: loaded.events ?? [],
        sessionCommandResults: loaded.sessionCommandResults ?? {},
        pendingCampaignCreations: loaded.pendingCampaignCreations ?? {},
        pendingSessionIntents: loaded.pendingSessionIntents ?? {},
        narrationProgress: loaded.narrationProgress ?? null,
      };
    }
    return createEmptyRuntimeState(manifest.initialState);
  }

  async function currentPlayer(state?: RuntimeState) {
    const resolvedState = state ?? (await readState());
    return resolvedState.currentPlayerId
      ? resolvedState.players[resolvedState.currentPlayerId] ?? null
      : null;
  }

  function scheduleCampaignConfirmation(
    command: CreateCampaignCommand,
    playerId: string,
  ): Promise<CreateCampaignResult> {
    let resolveConfirmation!: (result: CreateCampaignResult) => void;
    const confirmation = new Promise<CreateCampaignResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingCampaignConfirmations.set(command.commandId, confirmation);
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
      pendingCampaignConfirmations.delete(command.commandId);
      resolveConfirmation(finalResult);
    });
    return confirmation;
  }

  function scheduleIntentConfirmation(
    command: SubmitSessionIntentCommand,
    playerId: string,
  ): Promise<SubmitSessionIntentResult> {
    let resolveConfirmation!: (result: SubmitSessionIntentResult) => void;
    const confirmation = new Promise<SubmitSessionIntentResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingIntentConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: SubmitSessionIntentResult;
      if (manifest.faultRules.some(
        (rule) => rule.operation === 'submitIntent' && rule.outcome === 'rejected',
      )) {
        confirmationState.narrationProgress = null;
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'session.intent.unavailable',
            category: 'dependency',
            retry: 'manual',
          },
        };
      } else {
        const session = confirmationState.sessions[command.sessionId];
        confirmationState.position += 1;
        const actionPosition = String(confirmationState.position);
        const actionEventId = `event-action-${command.commandId}`;
        confirmationState.events.push({
          eventId: actionEventId,
          position: actionPosition,
          type: 'action',
          occurredAt: manifest.virtualTime.startsAt,
          campaignId: session.campaignId,
          sessionId: command.sessionId,
          commandId: command.commandId,
          actorName: session.characterName,
          text: command.text.trim(),
        });
        confirmationState.position += 1;
        const narrationPosition = String(confirmationState.position);
        const narrationEventId = `event-narration-${command.commandId}`;
        confirmationState.events.push({
          eventId: narrationEventId,
          position: narrationPosition,
          type: 'narration',
          occurredAt: manifest.virtualTime.startsAt,
          campaignId: session.campaignId,
          sessionId: command.sessionId,
          commandId: command.commandId,
          actorName: 'Рассказчик',
          text: 'Ключ входит в углубление. Камень тихо отвечает, и холодный воздух наполняет проход.',
        });
        confirmationState.narrationProgress = null;
        finalResult = {
          kind: 'confirmed',
          commandId: command.commandId,
          eventIds: [actionEventId, narrationEventId],
          position: narrationPosition,
        };
      }
      confirmationState.sessionCommandResults[command.commandId] = finalResult;
      delete confirmationState.pendingSessionIntents[command.commandId];
      record({
        operation: 'submitIntent',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingIntentConfirmations.delete(command.commandId);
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
        const pending = pendingCampaignCommands.get(command.commandId);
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
        pendingCampaignCommands.set(command.commandId, commandResult);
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

            scheduleCampaignConfirmation(command, player.playerId);
            pendingCampaignCommands.delete(command.commandId);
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
          pendingCampaignCommands.delete(command.commandId);
          resolveCommand(result);
        });
        return commandResult;
      },
      async lookupCommand(commandId) {
        const pending = pendingCampaignConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.commandResults[commandId];
        const durablePending = state.pendingCampaignCreations[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleCampaignConfirmation(durablePending.command, durablePending.playerId);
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
    session: {
      async getWorkspace(sessionId) {
        const state = await readState();
        const player = await currentPlayer(state);
        const session = state.sessions[sessionId];
        if (!session || !player || !session.memberIds.includes(player.playerId)) {
          throw new Error('Session not found');
        }
        const {
          ownerId: _ownerId,
          memberIds: _memberIds,
          ...workspace
        } = session;
        return workspace;
      },
      async submitIntent(command) {
        const savedState = await readState();
        const previous = savedState.sessionCommandResults[command.commandId];
        if (previous) return previous;
        const pending = pendingIntentCommands.get(command.commandId);
        if (pending) return pending;

        record({
          operation: 'submitIntent',
          commandId: command.commandId,
          outcome: 'requested',
        });
        let resolveCommand!: (result: SubmitSessionIntentResult) => void;
        const commandResult = new Promise<SubmitSessionIntentResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingIntentCommands.set(command.commandId, commandResult);
        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          const session = state.sessions[command.sessionId];
          let immediateResult: SubmitSessionIntentResult | null = null;
          const text = command.text.trim();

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
          } else if (!session || !session.memberIds.includes(player.playerId)) {
            immediateResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'session.not-found',
                category: 'notFound',
                retry: 'never',
              },
            };
          } else if (!session.capabilities.canSubmitIntent) {
            immediateResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'session.intent.forbidden',
                category: 'authorization',
                retry: 'never',
              },
            };
          } else if (!text) {
            immediateResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'session.intent.validation',
                category: 'validation',
                retry: 'never',
                fieldIssues: [{ path: 'text', code: 'session.intent.text.invalid' }],
              },
            };
          } else {
            const accepted: SubmitSessionIntentResult = {
              kind: 'accepted',
              commandId: command.commandId,
            };
            state.sessionCommandResults[command.commandId] = accepted;
            state.pendingSessionIntents[command.commandId] = {
              command: { ...command, text },
              playerId: player.playerId,
            };
            state.narrationProgress = {
              sessionId: command.sessionId,
              text: 'Ключ входит в углубление, но прежде чем Эйра успевает повернуть его…',
            };
            record({
              operation: 'submitIntent',
              commandId: command.commandId,
              outcome: 'accepted',
            });
            await store.save(namespace, state);

            scheduleIntentConfirmation({ ...command, text }, player.playerId);
            pendingIntentCommands.delete(command.commandId);
            resolveCommand(accepted);
            return;
          }

          const result = immediateResult!;
          state.sessionCommandResults[command.commandId] = result;
          record({
            operation: 'submitIntent',
            commandId: command.commandId,
            outcome: result.kind,
          });
          await store.save(namespace, state);
          pendingIntentCommands.delete(command.commandId);
          resolveCommand(result);
        });
        return commandResult;
      },
      async lookupCommand(commandId) {
        const pending = pendingIntentConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.sessionCommandResults[commandId];
        const durablePending = state.pendingSessionIntents[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleIntentConfirmation(durablePending.command, durablePending.playerId);
        }
        return result ?? { kind: 'unknown' as const };
      },
      async getNarrationProgress(sessionId) {
        const state = await readState();
        const progress = state.narrationProgress;
        return progress?.sessionId === sessionId ? progress : null;
      },
    },
    history: {
      async getEvents({ sessionId }) {
        const state = await readState();
        const player = await currentPlayer(state);
        const session = state.sessions[sessionId];
        if (!session || !player || !session.memberIds.includes(player.playerId)) {
          throw new Error('Session not found');
        }
        return {
          events: state.events
            .filter((event) => event.sessionId === sessionId)
            .sort((left, right) => Number(left.position) - Number(right.position)),
        };
      },
    },
    navigation: {
      async getCanonicalRoute() {
        const state = await readState();
        const player = await currentPlayer(state);
        if (!player) return '/';
        const session = Object.values(state.sessions).find((candidate) =>
          candidate.memberIds.includes(player.playerId),
        );
        if (session) return `/sessions/${session.sessionId}`;
        const campaign = Object.values(state.campaigns).find((candidate) =>
          candidate.memberIds.includes(player.playerId),
        );
        return campaign ? `/campaigns/${campaign.campaignId}` : '/';
      },
    },
  };
}
