import { validateCampaignDraft } from '../model/campaignDraft';
import {
  createCharacterDraft,
  validateCharacterDraft,
} from '../model/characterDraft';
import type {
  CharacterSheetView,
  CompleteCharacterCommand,
  CompleteCharacterResult,
  CreateCampaignCommand,
  CreateCampaignResult,
  FrontendRuntime,
  InvitationPreview,
  JoinCampaignCommand,
  JoinCampaignResult,
  MockPresenceConnection,
  RuntimeTraceEntry,
  SaveCharacterDraftCommand,
  SaveCharacterDraftResult,
  SetReadyCommand,
  SetReadyResult,
  StartSessionCommand,
  StartSessionResult,
  SubmitSessionIntentCommand,
  SubmitSessionIntentResult,
} from './contracts';
import {
  characterDraftKey,
  createEmptyRuntimeState,
  normalizeInviteRef,
  shortCodeFor,
  type RuntimeSession,
  type RuntimeState,
  type RuntimeStateStore,
} from './runtimeStateStore';
import { buildLobbyView } from './lobbyLogic';
import type { InvitationSeed, ScenarioManifest } from './scenarios';
import { aqueductSceneView, sceneViewFromTitle } from './sceneView';
import { characterSheetFromConfirmed } from './characterSheetView';
import { buildPartyView } from './partyView';

export type RuntimeOptions = {
  manifest: ScenarioManifest;
  runId: string;
  store: RuntimeStateStore;
  /** Browser/unit test control only — never wired into product UI. */
  enableTestControl?: boolean;
};

export type MockRuntimeTestControl = {
  setPresence(input: {
    campaignId: string;
    playerId: string;
    presence: MockPresenceConnection;
  }): Promise<void>;
  setSpotlight(input: {
    sessionId: string;
    characterName: string;
  }): Promise<void>;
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
  } else if (manifest.scenarioId === 'join-by-invitation') {
    if (!manifest.expectedCommands.includes('joinCampaign')) {
      throw new Error('Scenario must declare the joinCampaign command');
    }
  } else if (manifest.scenarioId === 'two-actor-lobby') {
    if (!manifest.expectedCommands.includes('startSession')) {
      throw new Error('Scenario must declare the startSession command');
    }
  } else if (manifest.scenarioId === 'first-confirmed-event') {
    if (!manifest.expectedCommands.includes('submitIntent')) {
      throw new Error('Scenario must declare the submitIntent command');
    }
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
  const hasCharacter = Boolean(progress?.hasCharacter);
  return {
    campaignId: campaign.campaignId,
    name: campaign.name,
    phase: campaign.phase,
    activeSessionId: campaign.activeSessionId,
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
      canCreateCharacter: !hasCharacter,
      canManageInvitations: campaign.ownerId === playerId,
      canOpenLobby: hasCharacter && campaign.phase === 'preparation',
    },
  };
}

function actorNameFor(state: RuntimeState, campaignId: string, playerId: string): string {
  const campaign = state.campaigns[campaignId];
  return (
    campaign?.characterProgress[playerId]?.character?.name ??
    state.players[playerId]?.displayName ??
    'Игрок'
  );
}

const SESSION_PLAYER_KEY = 'dw-current-player-id';

function readSessionPlayerId(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage.getItem(SESSION_PLAYER_KEY);
  } catch {
    return null;
  }
}

function writeSessionPlayerId(playerId: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (playerId) window.sessionStorage.setItem(SESSION_PLAYER_KEY, playerId);
    else window.sessionStorage.removeItem(SESSION_PLAYER_KEY);
  } catch {
    // jsdom / private mode may reject storage; identity still lives in runtime state.
  }
}

export function createStatefulMockRuntime({
  manifest,
  runId,
  store,
  enableTestControl = false,
}: RuntimeOptions, execution?: RuntimeExecution): FrontendRuntime & {
  __testControl?: MockRuntimeTestControl;
} {
  validateManifest(manifest);

  const namespace = `${manifest.scenarioId}:v${manifest.schemaVersion}:${runId}`;
  const pendingCampaignCommands = new Map<string, Promise<CreateCampaignResult>>();
  const pendingCampaignConfirmations = new Map<string, Promise<CreateCampaignResult>>();
  const pendingJoinCommands = new Map<string, Promise<JoinCampaignResult>>();
  const pendingJoinConfirmations = new Map<string, Promise<JoinCampaignResult>>();
  const pendingCompleteCommands = new Map<string, Promise<CompleteCharacterResult>>();
  const pendingCompleteConfirmations = new Map<string, Promise<CompleteCharacterResult>>();
  const pendingReadyCommands = new Map<string, Promise<SetReadyResult>>();
  const pendingReadyConfirmations = new Map<string, Promise<SetReadyResult>>();
  const pendingStartCommands = new Map<string, Promise<StartSessionResult>>();
  const pendingStartConfirmations = new Map<string, Promise<StartSessionResult>>();
  const pendingIntentCommands = new Map<string, Promise<SubmitSessionIntentResult>>();
  const pendingIntentConfirmations = new Map<string, Promise<SubmitSessionIntentResult>>();
  let viewerPlayerId: string | null = null;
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
    const initial = manifest.initialState as {
      campaigns?: RuntimeState['campaigns'][string][];
      invitations?: InvitationSeed[];
      readiness?: RuntimeState['readiness'];
      presence?: RuntimeState['presence'];
      sessions?: RuntimeSession[];
      events?: RuntimeState['events'];
    };
    const state = createEmptyRuntimeState({
      campaigns: Array.isArray(initial.campaigns) ? initial.campaigns : [],
      invitations: Array.isArray(initial.invitations) ? initial.invitations : [],
      readiness: initial.readiness,
      presence: initial.presence,
      sessions: Array.isArray(initial.sessions) ? initial.sessions : [],
      events: Array.isArray(initial.events) ? initial.events : [],
    });
    for (const identity of manifest.identities) {
      state.players[identity.playerId] = {
        playerId: identity.playerId,
        displayName: identity.displayName,
      };
    }
    return state;
  }

  function normalizeRuntimeState(state: RuntimeState): RuntimeState {
    return {
      currentPlayerId: state.currentPlayerId,
      players: state.players,
      campaigns: state.campaigns,
      invitations: state.invitations || {},
      characterDrafts: state.characterDrafts || {},
      readiness: state.readiness || {},
      presence: state.presence || {},
      sessions: state.sessions || {},
      events: state.events || [],
      commandResults: state.commandResults,
      joinCommandResults: state.joinCommandResults || {},
      completeCharacterResults: state.completeCharacterResults || {},
      readyCommandResults: state.readyCommandResults || {},
      startSessionResults: state.startSessionResults || {},
      sessionCommandResults: state.sessionCommandResults || {},
      pendingCampaignCreations: state.pendingCampaignCreations || {},
      pendingJoins: state.pendingJoins || {},
      pendingCharacterCompletions: state.pendingCharacterCompletions || {},
      pendingReadyCommands: state.pendingReadyCommands || {},
      pendingStartSessions: state.pendingStartSessions || {},
      pendingSessionIntents: state.pendingSessionIntents || {},
      narrationProgress: state.narrationProgress ?? null,
      position: state.position,
    };
  }

  async function currentPlayer(state?: RuntimeState) {
    const resolvedState = state ?? (await readState());
    const sessionPlayerId = readSessionPlayerId();
    if (sessionPlayerId) {
      viewerPlayerId = sessionPlayerId;
    }
    // In the browser, identity is tab-scoped via sessionStorage. In node contract
    // tests without window, fall back to the durable currentPlayerId.
    const playerId = sessionPlayerId
      ?? viewerPlayerId
      ?? (typeof window === 'undefined' ? resolvedState.currentPlayerId : null);
    return playerId ? resolvedState.players[playerId] ?? null : null;
  }

  function touchPresence(state: RuntimeState, campaignId: string, playerId: string) {
    state.presence[campaignId] = {
      ...(state.presence[campaignId] ?? {}),
      [playerId]: 'online',
    };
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
            canOpenLobby: false,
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
        confirmationState.readiness[command.campaignId] = {
          ...(confirmationState.readiness[command.campaignId] ?? {}),
          [playerId]: false,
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

  function scheduleReadyConfirmation(
    command: SetReadyCommand,
    playerId: string,
  ): Promise<SetReadyResult> {
    let resolveConfirmation!: (result: SetReadyResult) => void;
    const confirmation = new Promise<SetReadyResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingReadyConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: SetReadyResult;
      const campaign = confirmationState.campaigns[command.campaignId];
      const progress = campaign?.characterProgress[playerId];
      if (!campaign || !campaign.memberIds.includes(playerId)) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'lobby.campaign-unavailable',
            category: 'notFound',
            retry: 'never',
          },
        };
      } else if (campaign.phase !== 'preparation') {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'lobby.session-already-active',
            category: 'conflict',
            retry: 'never',
          },
        };
      } else if (!progress?.hasCharacter) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'lobby.character-required',
            category: 'conflict',
            retry: 'never',
          },
        };
      } else {
        confirmationState.readiness[command.campaignId] = {
          ...(confirmationState.readiness[command.campaignId] ?? {}),
          [playerId]: command.ready,
        };
        touchPresence(confirmationState, command.campaignId, playerId);
        confirmationState.position += 1;
        finalResult = {
          kind: 'confirmed',
          commandId: command.commandId,
          campaignId: command.campaignId,
          ready: command.ready,
          eventIds: [`event-ready-${confirmationState.position}`],
          position: String(confirmationState.position),
        };
      }
      confirmationState.readyCommandResults[command.commandId] = finalResult;
      delete confirmationState.pendingReadyCommands[command.commandId];
      record({
        operation: 'setReady',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingReadyConfirmations.delete(command.commandId);
      resolveConfirmation(finalResult);
    });
    return confirmation;
  }

  function scheduleStartConfirmation(
    command: StartSessionCommand,
    playerId: string,
  ): Promise<StartSessionResult> {
    let resolveConfirmation!: (result: StartSessionResult) => void;
    const confirmation = new Promise<StartSessionResult>((resolve) => {
      resolveConfirmation = resolve;
    });
    pendingStartConfirmations.set(command.commandId, confirmation);
    runtimeExecution.schedule(async () => {
      const confirmationState = await readState();
      let finalResult: StartSessionResult;
      const campaign = confirmationState.campaigns[command.campaignId];
      if (!campaign || campaign.ownerId !== playerId) {
        finalResult = {
          kind: 'rejected',
          commandId: command.commandId,
          problem: {
            code: 'lobby.start.forbidden',
            category: 'authorization',
            retry: 'never',
          },
        };
      } else if (campaign.phase === 'active' && campaign.activeSessionId) {
        finalResult = {
          kind: 'confirmed',
          commandId: command.commandId,
          campaignId: command.campaignId,
          sessionId: campaign.activeSessionId,
          eventIds: [],
          position: String(confirmationState.position),
        };
      } else {
        const lobby = buildLobbyView({
          campaign,
          players: confirmationState.players,
          viewer: confirmationState.players[playerId],
          readiness: confirmationState.readiness[command.campaignId] ?? {},
          presence: confirmationState.presence[command.campaignId] ?? {},
        });
        if (lobby.startBlockReasons.length > 0) {
          finalResult = {
            kind: 'rejected',
            commandId: command.commandId,
            problem: {
              code: 'lobby.start.blocked',
              category: 'conflict',
              retry: 'manual',
            },
          };
        } else {
          confirmationState.position += 1;
          const sessionId = `session-${manifest.seed}-${command.commandId}`
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, '-')
            .replace(/^-|-$/g, '');
          const sceneTitle = campaign.initialSituation;
          const sceneEventId = `event-session-started-${confirmationState.position}`;
          campaign.phase = 'active';
          campaign.activeSessionId = sessionId;
          const spotlightCharacterName =
            campaign.characterProgress[campaign.ownerId]?.character?.name ??
            campaign.memberIds
              .map((memberId) => campaign.characterProgress[memberId]?.character?.name)
              .find((name): name is string => Boolean(name)) ??
            'Группа';
          confirmationState.sessions[sessionId] = {
            sessionId,
            campaignId: campaign.campaignId,
            ownerId: campaign.ownerId,
            memberIds: campaign.memberIds,
            startedAt: manifest.virtualTime.startsAt,
            sceneTitle,
            spotlightCharacterName,
            scene: sceneViewFromTitle(
              sceneTitle,
              sceneEventId,
              campaign.memberIds.map((memberId) => ({
                displayName: confirmationState.players[memberId]?.displayName ?? 'Игрок',
                characterName: campaign.characterProgress[memberId]?.character?.name,
              })),
            ),
          };
          confirmationState.events.push({
            eventId: sceneEventId,
            position: String(confirmationState.position),
            type: 'state',
            occurredAt: manifest.virtualTime.startsAt,
            campaignId: campaign.campaignId,
            sessionId,
            text: `Началась сцена «${sceneTitle}»`,
          });
          finalResult = {
            kind: 'confirmed',
            commandId: command.commandId,
            campaignId: command.campaignId,
            sessionId,
            eventIds: [sceneEventId],
            position: String(confirmationState.position),
          };
        }
      }
      confirmationState.startSessionResults[command.commandId] = finalResult;
      delete confirmationState.pendingStartSessions[command.commandId];
      record({
        operation: 'startSession',
        commandId: command.commandId,
        outcome: finalResult.kind,
      });
      await store.save(namespace, confirmationState);
      pendingStartConfirmations.delete(command.commandId);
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
        const actorName = actorNameFor(confirmationState, session.campaignId, playerId);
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
          actorName,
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
        viewerPlayerId = player.playerId;
        writeSessionPlayerId(player.playerId);
        await store.save(namespace, state);
        return player;
      },
      async signOut() {
        const state = await readState();
        state.currentPlayerId = null;
        viewerPlayerId = null;
        writeSessionPlayerId(null);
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
    lobby: {
      async getLobby(campaignId) {
        const state = await readState();
        const player = await currentPlayer(state);
        const campaign = state.campaigns[campaignId];
        if (!campaign || !player || !campaign.memberIds.includes(player.playerId)) {
          throw new Error('Lobby unavailable');
        }
        if (!campaign.characterProgress[player.playerId]?.hasCharacter) {
          throw new Error('Lobby requires a completed character');
        }
        touchPresence(state, campaignId, player.playerId);
        await store.save(namespace, state);
        return buildLobbyView({
          campaign,
          players: state.players,
          viewer: player,
          readiness: state.readiness[campaignId] ?? {},
          presence: state.presence[campaignId] ?? {},
        });
      },
      async setReady(command) {
        const savedState = await readState();
        const previous = savedState.readyCommandResults[command.commandId];
        if (previous) return previous;
        const pending = pendingReadyCommands.get(command.commandId);
        if (pending) return pending;

        let resolveCommand!: (result: SetReadyResult) => void;
        const commandResult = new Promise<SetReadyResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingReadyCommands.set(command.commandId, commandResult);
        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          if (!player) {
            const rejected: SetReadyResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'access.sign-in-required',
                category: 'authorization',
                retry: 'never',
              },
            };
            state.readyCommandResults[command.commandId] = rejected;
            record({
              operation: 'setReady',
              commandId: command.commandId,
              outcome: 'rejected',
            });
            await store.save(namespace, state);
            pendingReadyCommands.delete(command.commandId);
            resolveCommand(rejected);
            return;
          }
          const accepted: SetReadyResult = {
            kind: 'accepted',
            commandId: command.commandId,
          };
          state.readyCommandResults[command.commandId] = accepted;
          state.pendingReadyCommands[command.commandId] = {
            command,
            playerId: player.playerId,
          };
          record({
            operation: 'setReady',
            commandId: command.commandId,
            outcome: 'accepted',
          });
          await store.save(namespace, state);
          void scheduleReadyConfirmation(command, player.playerId);
          pendingReadyCommands.delete(command.commandId);
          resolveCommand(accepted);
        });
        return commandResult;
      },
      async lookupReadyCommand(commandId) {
        const pending = pendingReadyConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.readyCommandResults[commandId];
        const durablePending = state.pendingReadyCommands[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleReadyConfirmation(
            durablePending.command,
            durablePending.playerId,
          );
        }
        return result ?? { kind: 'unknown' as const };
      },
      async startSession(command) {
        const savedState = await readState();
        const previous = savedState.startSessionResults[command.commandId];
        if (previous) return previous;
        const pending = pendingStartCommands.get(command.commandId);
        if (pending) return pending;

        let resolveCommand!: (result: StartSessionResult) => void;
        const commandResult = new Promise<StartSessionResult>((resolve) => {
          resolveCommand = resolve;
        });
        pendingStartCommands.set(command.commandId, commandResult);
        runtimeExecution.schedule(async () => {
          const state = await readState();
          const player = await currentPlayer(state);
          if (!player) {
            const rejected: StartSessionResult = {
              kind: 'rejected',
              commandId: command.commandId,
              problem: {
                code: 'access.sign-in-required',
                category: 'authorization',
                retry: 'never',
              },
            };
            state.startSessionResults[command.commandId] = rejected;
            record({
              operation: 'startSession',
              commandId: command.commandId,
              outcome: 'rejected',
            });
            await store.save(namespace, state);
            pendingStartCommands.delete(command.commandId);
            resolveCommand(rejected);
            return;
          }
          const accepted: StartSessionResult = {
            kind: 'accepted',
            commandId: command.commandId,
          };
          state.startSessionResults[command.commandId] = accepted;
          state.pendingStartSessions[command.commandId] = {
            command,
            playerId: player.playerId,
          };
          record({
            operation: 'startSession',
            commandId: command.commandId,
            outcome: 'accepted',
          });
          await store.save(namespace, state);
          void scheduleStartConfirmation(command, player.playerId);
          pendingStartCommands.delete(command.commandId);
          resolveCommand(accepted);
        });
        return commandResult;
      },
      async lookupStartCommand(commandId) {
        const pending = pendingStartConfirmations.get(commandId);
        if (pending) return pending;
        const state = await readState();
        const result = state.startSessionResults[commandId];
        const durablePending = state.pendingStartSessions[commandId];
        if (result?.kind === 'accepted' && durablePending) {
          return scheduleStartConfirmation(
            durablePending.command,
            durablePending.playerId,
          );
        }
        return result ?? { kind: 'unknown' as const };
      },
    },
    session: {
      async getWorkspace(sessionId) {
        const state = await readState();
        const player = await currentPlayer(state);
        const session = state.sessions[sessionId];
        const campaign = session ? state.campaigns[session.campaignId] : undefined;
        if (!session || !campaign || !player || !session.memberIds.includes(player.playerId)) {
          throw new Error('Session unavailable');
        }
        touchPresence(state, campaign.campaignId, player.playerId);
        await store.save(namespace, state);
        const characterName = actorNameFor(state, campaign.campaignId, player.playerId);
        const confirmedCharacter =
          campaign.characterProgress[player.playerId]?.character;
        const scene =
          session.scene ??
          (session.sceneTitle === 'Печать под мостовой'
            ? aqueductSceneView(
                state.events.find(
                  (event) =>
                    event.sessionId === sessionId && event.type === 'state',
                )?.eventId ?? 'event-seed-scene',
              )
            : sceneViewFromTitle(
                session.sceneTitle,
                state.events.find(
                  (event) =>
                    event.sessionId === sessionId && event.type === 'state',
                )?.eventId ?? `event-session-${sessionId}`,
                session.memberIds.map((memberId) => ({
                  displayName: state.players[memberId]?.displayName ?? 'Игрок',
                  characterName: campaign.characterProgress[memberId]?.character?.name,
                })),
              ));
        let character: CharacterSheetView;
        if (session.characterSheet) {
          character = session.characterSheet;
        } else if (confirmedCharacter) {
          character = characterSheetFromConfirmed(confirmedCharacter);
        } else {
          throw new Error('Character sheet unavailable');
        }
        const campaignPresence = state.presence[campaign.campaignId] ?? {};
        const campaignReady = state.readiness[campaign.campaignId] ?? {};
        const spotlightName =
          session.spotlightCharacterName ??
          campaign.characterProgress[campaign.ownerId]?.character?.name ??
          characterName;
        const party = buildPartyView({
          spotlightCharacterName: spotlightName,
          members: session.memberIds.map((memberId) => ({
            playerId: memberId,
            displayName: state.players[memberId]?.displayName ?? 'Игрок',
            character: campaign.characterProgress[memberId]?.character,
            presence: campaignPresence[memberId] ?? 'offline',
            ready: Boolean(campaignReady[memberId]),
          })),
        });
        return {
          sessionId,
          campaignId: campaign.campaignId,
          campaignName: campaign.name,
          sceneTitle: session.sceneTitle,
          scene,
          character,
          party,
          characterName,
          playerDisplayName: player.displayName,
          spotlightName,
          phase: 'active' as const,
          presetId: 'history-center' as const,
          capabilities: {
            canSubmitIntent: session.capabilities?.canSubmitIntent ?? true,
          },
          members: session.memberIds.map((memberId) => ({
            playerId: memberId,
            displayName: state.players[memberId]?.displayName ?? 'Игрок',
            characterName: campaign.characterProgress[memberId]?.character?.name,
          })),
        };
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
          } else if (!(session.capabilities?.canSubmitIntent ?? true)) {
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
              text: 'Ключ входит в углубление, но прежде чем персонаж успевает повернуть его…',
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
        const campaign = Object.values(state.campaigns).find((candidate) =>
          candidate.memberIds.includes(player.playerId),
        );
        if (!campaign) return '/';
        if (campaign.phase === 'active' && campaign.activeSessionId) {
          return `/sessions/${campaign.activeSessionId}`;
        }
        const progress = campaign.characterProgress[player.playerId];
        if (!progress?.hasCharacter) {
          if (campaign.ownerId === player.playerId) {
            return `/campaigns/${campaign.campaignId}`;
          }
          return `/campaigns/${campaign.campaignId}/character`;
        }
        if (campaign.ownerId === player.playerId) {
          return `/campaigns/${campaign.campaignId}`;
        }
        return `/campaigns/${campaign.campaignId}/lobby`;
      },
    },
    ...(enableTestControl
      ? {
          __testControl: {
            async setPresence(input: {
              campaignId: string;
              playerId: string;
              presence: MockPresenceConnection;
            }) {
              const state = await readState();
              state.presence[input.campaignId] = {
                ...(state.presence[input.campaignId] ?? {}),
                [input.playerId]: input.presence,
              };
              await store.save(namespace, state);
            },
            async setSpotlight(input: { sessionId: string; characterName: string }) {
              const state = await readState();
              const session = state.sessions[input.sessionId];
              if (!session) throw new Error('Session unavailable');
              session.spotlightCharacterName = input.characterName;
              await store.save(namespace, state);
            },
          } satisfies MockRuntimeTestControl,
        }
      : {}),
  };
}
