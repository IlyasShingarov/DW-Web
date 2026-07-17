import { validateCampaignDraft } from '../model/campaignDraft';
import {
  createCharacterDraft,
  validateCharacterDraft,
} from '../model/characterDraft';
import type {
  CompleteCharacterCommand,
  CompleteCharacterResult,
  CreateCampaignCommand,
  CreateCampaignResult,
  FrontendRuntime,
  InvitationPreview,
  JoinCampaignCommand,
  JoinCampaignResult,
  RuntimeTraceEntry,
  SaveCharacterDraftCommand,
  SaveCharacterDraftResult,
} from './contracts';
import {
  characterDraftKey,
  createEmptyRuntimeState,
  normalizeInviteRef,
  shortCodeFor,
  type RuntimeState,
  type RuntimeStateStore,
} from './runtimeStateStore';
import type { InvitationSeed, ScenarioManifest } from './scenarios';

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
  } else if (!manifest.expectedCommands.includes('joinCampaign')) {
    throw new Error('Scenario must declare the joinCampaign command');
  }
  if (new Set(manifest.identities.map(({ identityId }) => identityId)).size !== manifest.identities.length) {
    throw new Error('Scenario identity ids must be unique');
  }
}

function findInvitation(state: RuntimeState, inviteRef: string): InvitationSeed | undefined {
  return state.invitations[normalizeInviteRef(inviteRef)];
}

function buildPreview(
  state: RuntimeState,
  inviteRef: string,
  playerId: string | null,
): InvitationPreview {
  const normalized = normalizeInviteRef(inviteRef);
  const invitation = findInvitation(state, normalized);
  if (!invitation) {
    return { status: 'invalid', inviteRef: normalized };
  }
  if (invitation.status === 'revoked') {
    return { status: 'revoked', inviteRef: normalized };
  }
  if (invitation.status === 'unavailable') {
    return { status: 'unavailable', inviteRef: normalized };
  }

  const campaign = state.campaigns[invitation.campaignId];
  if (!campaign) {
    return { status: 'unavailable', inviteRef: normalized };
  }

  const memberCount = campaign.memberIds.length;
  const openSeats = Math.max(0, campaign.maxPlayers - memberCount);
  const base = {
    inviteRef: normalized,
    campaignId: campaign.campaignId,
    campaignName: campaign.name,
    ownerDisplayName: campaign.ownerDisplayName,
    rulesVersion: campaign.rulesVersion,
    memberCount,
    maxPlayers: campaign.maxPlayers,
  };

  if (playerId && campaign.memberIds.includes(playerId)) {
    return { status: 'already-member', ...base, openSeats };
  }
  if (openSeats === 0) {
    return { status: 'full', ...base, openSeats: 0 };
  }
  return { status: 'available', ...base, openSeats };
}

function projectCampaignCenter(
  campaign: RuntimeState['campaigns'][string],
  playerId: string,
) {
  const progress = campaign.characterProgress[playerId];
  return {
    campaignId: campaign.campaignId,
    name: campaign.name,
    phase: campaign.phase,
    ownerId: campaign.ownerId,
    ownerDisplayName: campaign.ownerDisplayName,
    memberIds: campaign.memberIds,
    maxPlayers: campaign.maxPlayers,
    rulesVersion: campaign.rulesVersion,
    tone: campaign.tone,
    contentLimits: campaign.contentLimits,
    initialSituation: campaign.initialSituation,
    invitations: campaign.invitations,
    characterProgress: campaign.characterProgress,
    capabilities: {
      canCreateCharacter: !progress?.hasCharacter,
      canManageInvitations: campaign.ownerId === playerId,
    },
  };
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
  const pendingJoinCommands = new Map<string, Promise<JoinCampaignResult>>();
  const pendingJoinConfirmations = new Map<string, Promise<JoinCampaignResult>>();
  const pendingCompleteCommands = new Map<string, Promise<CompleteCharacterResult>>();
  const pendingCompleteConfirmations = new Map<string, Promise<CompleteCharacterResult>>();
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
    if (loaded) return normalizeRuntimeState(loaded);
    return createEmptyRuntimeState(manifest.initialState);
  }

  function normalizeRuntimeState(state: RuntimeState): RuntimeState {
    return {
      currentPlayerId: state.currentPlayerId,
      players: state.players,
      campaigns: state.campaigns,
      invitations: state.invitations || {},
      characterDrafts: state.characterDrafts || {},
      commandResults: state.commandResults,
      joinCommandResults: state.joinCommandResults || {},
      completeCharacterResults: state.completeCharacterResults || {},
      pendingCampaignCreations: state.pendingCampaignCreations || {},
      pendingJoins: state.pendingJoins || {},
      pendingCharacterCompletions: state.pendingCharacterCompletions || {},
      position: state.position,
    };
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
    displayName: string,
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
        const shortCode = shortCodeFor(manifest.seed, command.commandId);
        const linkToken = `invite-${campaignId}`;
        confirmationState.position += 1;
        confirmationState.campaigns[campaignId] = {
          campaignId,
          name: command.payload.name.trim(),
          phase: 'preparation',
          ownerId: playerId,
          ownerDisplayName: displayName,
          memberIds: [playerId],
          maxPlayers: command.payload.maxPlayers,
          rulesVersion: command.payload.rulesVersion,
          tone: command.payload.tone.trim(),
          contentLimits: command.payload.contentLimits.trim(),
          initialSituation: command.payload.initialSituation.trim(),
          invitations: [{ shortCode, linkPath: `/join/${shortCode}` }],
          characterProgress: { [playerId]: { hasCharacter: false } },
          capabilities: {
            canCreateCharacter: true,
            canManageInvitations: true,
          },
        };
        const invitation: InvitationSeed = {
          inviteRef: shortCode,
          shortCode,
          linkToken,
          campaignId,
          status: 'active',
        };
        confirmationState.invitations[normalizeInviteRef(shortCode)] = invitation;
        confirmationState.invitations[normalizeInviteRef(linkToken)] = invitation;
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

  function scheduleJoinConfirmation(
    command: JoinCampaignCommand,
    playerId: string,
  ): Promise<JoinCampaignResult> {
    let resolveConfirmation!: (result: JoinCampaignResult) => void;
    const confirmation = new Promise<JoinCampaignResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingJoinConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: JoinCampaignResult;
      if (manifest.faultRules.some(
        (rule) => rule.operation === 'joinCampaign' && rule.outcome === 'rejected',
      )) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'invitation.join.unavailable',
            category: 'dependency',
            retry: 'manual',
          },
        };
      } else {
        const preview = buildPreview(confirmationState, command.inviteRef, playerId);
        if (preview.status !== 'available') {
          finalResult = {
            kind: 'rejected',
            commandId: command.commandId,
            problem: {
              code: `invitation.${preview.status}`,
              category: preview.status === 'full' ? 'capacity' : 'notFound',
              retry: 'never',
            },
          };
        } else {
          const campaign = confirmationState.campaigns[preview.campaignId];
          campaign.memberIds = [...campaign.memberIds, playerId];
          campaign.characterProgress = {
            ...campaign.characterProgress,
            [playerId]: { hasCharacter: false },
          };
          confirmationState.position += 1;
          finalResult = {
            kind: 'confirmed',
            commandId: command.commandId,
            campaignId: campaign.campaignId,
            eventIds: [`event-player-joined-${confirmationState.position}`],
            position: String(confirmationState.position),
          };
        }
      }
      confirmationState.joinCommandResults[command.commandId] = finalResult;
      delete confirmationState.pendingJoins[command.commandId];
      record({
        operation: 'joinCampaign',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingJoinConfirmations.delete(command.commandId);
      resolveConfirmation(finalResult);
    });
    return confirmation;
  }

  function scheduleCompleteConfirmation(
    command: CompleteCharacterCommand,
    playerId: string,
  ): Promise<CompleteCharacterResult> {
    let resolveConfirmation!: (result: CompleteCharacterResult) => void;
    const confirmation = new Promise<CompleteCharacterResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingCompleteConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: CompleteCharacterResult;
      const campaign = confirmationState.campaigns[command.campaignId];
      const issues = validateCharacterDraft(command.payload);
      const issuePaths = Object.keys(issues) as Array<keyof typeof issues>;

      if (!campaign || !campaign.memberIds.includes(playerId)) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'character.campaign-unavailable',
            category: 'notFound',
            retry: 'never',
          },
        };
      } else if (campaign.characterProgress[playerId]?.hasCharacter) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'character.already-exists',
            category: 'conflict',
            retry: 'never',
          },
        };
      } else if (issuePaths.length > 0) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'character.validation',
            category: 'validation',
            retry: 'never',
            fieldIssues: issuePaths.map((path) => ({ path, code: 'required' })),
          },
        };
      } else {
        const confirmedDraft = {
          name: command.payload.name.trim(),
          characterClass: command.payload.characterClass,
          look: command.payload.look.trim(),
          bond: command.payload.bond.trim(),
        };
        campaign.characterProgress = {
          ...campaign.characterProgress,
          [playerId]: {
            hasCharacter: true,
            character: confirmedDraft,
          },
        };
        const draftKey = characterDraftKey(command.campaignId, playerId);
        confirmationState.characterDrafts[draftKey] = {
          draft: confirmedDraft,
          revision:
            (confirmationState.characterDrafts[draftKey]?.revision ?? 0) + 1,
        };
        confirmationState.position += 1;
        finalResult = {
          kind: 'confirmed',
          commandId: command.commandId,
          campaignId: command.campaignId,
          eventIds: [`event-character-completed-${confirmationState.position}`],
          position: String(confirmationState.position),
        };
      }

      confirmationState.completeCharacterResults[command.commandId] = finalResult;
      delete confirmationState.pendingCharacterCompletions[command.commandId];
      record({
        operation: 'completeCharacter',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingCompleteConfirmations.delete(command.commandId);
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

            scheduleCampaignConfirmation(command, player.playerId, player.displayName);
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
          const player = state.players[durablePending.playerId];
          return scheduleCampaignConfirmation(
            durablePending.command,
            durablePending.playerId,
            player?.displayName ?? 'Игрок',
          );
        }
        return result ?? { kind: 'unknown' as const };
      },
      async previewInvitation(inviteRef) {
        const state = await readState();
        const player = await currentPlayer(state);
        return buildPreview(state, inviteRef, player?.playerId ?? null);
      },
      async joinCampaign(command) {
        const savedState = await readState();
        const previous = savedState.joinCommandResults[command.commandId];
        if (previous) return previous;
        const pending = pendingJoinCommands.get(command.commandId);
        if (pending) return pending;

        record({
          operation: 'joinCampaign',
          commandId: command.commandId,
          outcome: 'requested',
        });
        let resolveCommand!: (result: JoinCampaignResult) => void;
        const commandResult = new Promise<JoinCampaignResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingJoinCommands.set(command.commandId, commandResult);
        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          let immediateResult: JoinCampaignResult | null = null;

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
          } else {
            const preview = buildPreview(state, command.inviteRef, player.playerId);
            if (preview.status === 'already-member') {
              immediateResult = {
                kind: 'rejected',
                commandId: command.commandId,
                problem: {
                  code: 'invitation.already-member',
                  category: 'conflict',
                  retry: 'never',
                },
              };
            } else if (preview.status !== 'available') {
              immediateResult = {
                kind: 'rejected',
                commandId: command.commandId,
                problem: {
                  code: `invitation.${preview.status}`,
                  category: preview.status === 'full' ? 'capacity' : 'notFound',
                  retry: 'never',
                },
              };
            } else {
              const accepted: JoinCampaignResult = {
                kind: 'accepted',
                commandId: command.commandId,
              };
              state.joinCommandResults[command.commandId] = accepted;
              state.pendingJoins[command.commandId] = {
                command: {
                  ...command,
                  inviteRef: normalizeInviteRef(command.inviteRef),
                },
                playerId: player.playerId,
              };
              record({
                operation: 'joinCampaign',
                commandId: command.commandId,
                outcome: 'accepted',
              });
              await store.save(namespace, state);

              scheduleJoinConfirmation(
                { ...command, inviteRef: normalizeInviteRef(command.inviteRef) },
                player.playerId,
              );
              pendingJoinCommands.delete(command.commandId);
              resolveCommand(accepted);
              return;
            }
          }

          const result = immediateResult!;
          state.joinCommandResults[command.commandId] = result;
          record({
            operation: 'joinCampaign',
            commandId: command.commandId,
            outcome: result.kind,
          });
          await store.save(namespace, state);
          pendingJoinCommands.delete(command.commandId);
          resolveCommand(result);
        });
        return commandResult;
      },
      async lookupJoinCommand(commandId) {
        const pending = pendingJoinConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.joinCommandResults[commandId];
        const durablePending = state.pendingJoins[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleJoinConfirmation(durablePending.command, durablePending.playerId);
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
        return projectCampaignCenter(campaign, player.playerId);
      },
    },
    character: {
      async getDraft(campaignId) {
        const state = await readState();
        const player = await currentPlayer(state);
        const campaign = state.campaigns[campaignId];
        if (!campaign || !player || !campaign.memberIds.includes(player.playerId)) {
          throw new Error('Character draft unavailable');
        }
        const progress = campaign.characterProgress[player.playerId];
        const stored = state.characterDrafts[
          characterDraftKey(campaignId, player.playerId)
        ];
        if (progress?.hasCharacter && progress.character) {
          return {
            campaignId,
            status: 'completed' as const,
            draft: progress.character,
            revision: stored?.revision ?? 1,
          };
        }
        return {
          campaignId,
          status: 'draft' as const,
          draft: stored?.draft ?? createCharacterDraft(),
          revision: stored?.revision ?? 0,
        };
      },
      async saveDraft(command: SaveCharacterDraftCommand): Promise<SaveCharacterDraftResult> {
        const state = await readState();
        const player = await currentPlayer(state);
        const campaign = state.campaigns[command.campaignId];
        if (!player || !campaign || !campaign.memberIds.includes(player.playerId)) {
          return {
            kind: 'rejected',
            commandId: command.commandId,
            problem: {
              code: 'character.campaign-unavailable',
              category: 'notFound',
              retry: 'never',
            },
          };
        }
        if (campaign.characterProgress[player.playerId]?.hasCharacter) {
          return {
            kind: 'rejected',
            commandId: command.commandId,
            problem: {
              code: 'character.already-exists',
              category: 'conflict',
              retry: 'never',
            },
          };
        }

        const draftKey = characterDraftKey(command.campaignId, player.playerId);
        const previous = state.characterDrafts[draftKey];
        const revision = (previous?.revision ?? 0) + 1;
        state.characterDrafts[draftKey] = {
          draft: {
            name: command.payload.name,
            characterClass: command.payload.characterClass,
            look: command.payload.look,
            bond: command.payload.bond,
          },
          revision,
        };
        record({
          operation: 'saveCharacterDraft',
          commandId: command.commandId,
          outcome: 'confirmed',
        });
        await store.save(namespace, state);
        return {
          kind: 'confirmed',
          commandId: command.commandId,
          campaignId: command.campaignId,
          revision,
          eventIds: [],
          position: String(state.position),
        };
      },
      async complete(command) {
        const savedState = await readState();
        const previous = savedState.completeCharacterResults[command.commandId];
        if (previous) return previous;
        const pending = pendingCompleteCommands.get(command.commandId);
        if (pending) return pending;

        let resolveCommand!: (result: CompleteCharacterResult) => void;
        const commandResult = new Promise<CompleteCharacterResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingCompleteCommands.set(command.commandId, commandResult);

        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          if (!player) {
            const rejected: CompleteCharacterResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'access.sign-in-required',
                category: 'authorization',
                retry: 'never',
              },
            };
            state.completeCharacterResults[command.commandId] = rejected;
            record({
              operation: 'completeCharacter',
              commandId: command.commandId,
              outcome: 'rejected',
            });
            await store.save(namespace, state);
            pendingCompleteCommands.delete(command.commandId);
            resolveCommand(rejected);
            return;
          }

          const accepted: CompleteCharacterResult = {
            kind: 'accepted',
            commandId: command.commandId,
          };
          state.completeCharacterResults[command.commandId] = accepted;
          state.pendingCharacterCompletions[command.commandId] = {
            command,
            playerId: player.playerId,
          };
          record({
            operation: 'completeCharacter',
            commandId: command.commandId,
            outcome: 'accepted',
          });
          await store.save(namespace, state);
          void scheduleCompleteConfirmation(command, player.playerId);
          pendingCompleteCommands.delete(command.commandId);
          resolveCommand(accepted);
        });

        return commandResult;
      },
      async lookupCompleteCommand(commandId) {
        const pending = pendingCompleteConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.completeCharacterResults[commandId];
        const durablePending = state.pendingCharacterCompletions[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleCompleteConfirmation(
            durablePending.command,
            durablePending.playerId,
          );
        }
        return result ?? { kind: 'unknown' as const };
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
        if (!campaign) return '/';
        if (campaign.ownerId === player.playerId) {
          return `/campaigns/${campaign.campaignId}`;
        }
        const progress = campaign.characterProgress[player.playerId];
        if (!progress?.hasCharacter) {
          return `/campaigns/${campaign.campaignId}/character`;
        }
        return `/campaigns/${campaign.campaignId}`;
      },
    },
  };
}
