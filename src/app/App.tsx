import {
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  createCampaignDraft,
  type CampaignDraft,
  type CampaignDraftIssues,
  validateCampaignDraft,
} from './model/campaignDraft';
import {
  CHARACTER_CLASS_OPTIONS,
  characterClassLabel,
  createCharacterDraft,
  type CharacterDraft,
  type CharacterDraftIssues,
  validateCharacterDraft,
} from './model/characterDraft';
import type {
  CampaignCenter,
  CurrentPlayer,
  FrontendRuntime,
  GameEvent,
  InvitationPreview,
  LobbyView,
  NarrationProgress,
  PartyMemberView,
  SessionWorkspace,
} from './runtime/contracts';
import { presenceLabel } from './runtime/partyView';
import {
  createCampaignDraftRecord,
  createCharacterDraftRecord,
  createPendingCampaignCommand,
  createPendingCharacterCommand,
  createPendingSessionCommand,
  createSessionIntentDraftRecord,
  type FrontendRepositories,
} from './repositories/localRepositories';
import {
  PANEL_LABELS,
  PANEL_ORDER,
  isInspectorPanelId,
  panelShortcutId,
  type PanelId,
} from './workspace/panelLayout';
import {
  PRESET_LABELS,
  activePanelLayout,
  resolveHistoryWidthPx,
  type WorkspacePresetId,
  type WorkspaceSessionLayout,
} from './workspace/workspacePresets';
import { WorkspaceSessionAdapter } from './workspace/WorkspaceSessionAdapter';
import { CharacterInspector } from './workspace/CharacterInspector';
import { PartyInspector } from './workspace/PartyInspector';
import { SceneInspector } from './workspace/SceneInspector';

export type MockIdentityOption = {
  identityId: string;
  displayName: string;
  subtitle: string;
};

export type AppEntry =
  | { kind: 'create-campaign'; identityId: 'new-owner' }
  | { kind: 'seeded-session'; identityId: 'session-player'; sessionId: string };

type BrowserLocation = { pathname: string; search: string };
type Navigate = (to: string, options?: { replace?: boolean }) => void;

const DEFAULT_ENTRY: AppEntry = { kind: 'create-campaign', identityId: 'new-owner' };

const DEFAULT_IDENTITIES: MockIdentityOption[] = [
  { identityId: 'new-owner', displayName: 'Алексей', subtitle: 'Новый игрок' },
];

function identitiesForEntry(entry: AppEntry): MockIdentityOption[] {
  if (entry.kind === 'seeded-session') {
    return [
      {
        identityId: entry.identityId,
        displayName: 'Алексей',
        subtitle: 'Игрок сессии',
      },
    ];
  }
  return DEFAULT_IDENTITIES;
}

function readLocation(): BrowserLocation {
  return { pathname: window.location.pathname, search: window.location.search };
}

function useBrowserNavigation(): [BrowserLocation, Navigate] {
  const [location, setLocation] = useState(readLocation);

  useEffect(() => {
    const handlePopState = () => setLocation(readLocation());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback<Navigate>((to, options) => {
    window.history[options?.replace ? 'replaceState' : 'pushState'](null, '', to);
    setLocation(readLocation());
  }, []);

  return [location, navigate];
}

function AppLink({
  to,
  navigate,
  children,
  className,
}: {
  to: string;
  navigate: Navigate;
  children: ReactNode;
  className?: string;
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      navigate(to);
    }
  }

  return (
    <a href={to} onClick={follow} className={className}>
      {children}
    </a>
  );
}

function Shell({
  player,
  navigate,
  children,
}: {
  player: CurrentPlayer | null;
  navigate: Navigate;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <header className="site-header">
        <AppLink to="/" navigate={navigate} className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>DWEngine</span>
        </AppLink>
        <div className="header-state">
          <span className="connection"><span aria-hidden="true" />Mock runtime · live</span>
          <span>{player ? player.displayName : 'Гость'}</span>
        </div>
      </header>
      <main className="site-main">{children}</main>
    </div>
  );
}

export function App({
  runtime,
  repositories,
  identities,
  entry = DEFAULT_ENTRY,
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
  identities?: MockIdentityOption[];
  entry?: AppEntry;
}) {
  const resolvedIdentities = identities ?? identitiesForEntry(entry);
  const [location, navigate] = useBrowserNavigation();
  const [player, setPlayer] = useState<CurrentPlayer | null | undefined>();
  const joinMatch = location.pathname.match(/^\/join\/([^/]+)$/);
  const characterMatch = location.pathname.match(/^\/campaigns\/([^/]+)\/character$/);
  const lobbyMatch = location.pathname.match(/^\/campaigns\/([^/]+)\/lobby$/);
  const sessionMatch = location.pathname.match(/^\/sessions\/([^/]+)$/);

  useEffect(() => {
    let active = true;
    void runtime.access.getCurrentPlayer().then((currentPlayer) => {
      if (active) setPlayer(currentPlayer);
    });
    return () => {
      active = false;
    };
  }, [runtime]);

  useEffect(() => {
    if (player !== null) return;
    if (location.pathname === '/campaigns/new') {
      const returnTo = `${location.pathname}${location.search || '?step=basics'}`;
      navigate(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`, { replace: true });
      return;
    }
    if (characterMatch || lobbyMatch || sessionMatch) {
      navigate(
        `/sign-in?returnTo=${encodeURIComponent(location.pathname)}`,
        { replace: true },
      );
    }
  }, [characterMatch, lobbyMatch, location.pathname, location.search, navigate, player, sessionMatch]);

  useEffect(() => {
    if (
      !player ||
      location.pathname === '/campaigns/new' ||
      location.pathname === '/sign-in' ||
      joinMatch
    ) return;
    // Character creation is an interruptible nested task: stay on /character while drafting.
    if (characterMatch) return;
    if (lobbyMatch || sessionMatch) {
      let active = true;
      void runtime.navigation.getCanonicalRoute().then((canonicalRoute) => {
        if (!active) return;
        if (
          sessionMatch &&
          canonicalRoute.startsWith('/sessions/') &&
          canonicalRoute !== location.pathname
        ) {
          navigate(canonicalRoute, { replace: true });
        }
        if (
          lobbyMatch &&
          canonicalRoute.startsWith('/sessions/')
        ) {
          navigate(canonicalRoute, { replace: true });
        }
        if (
          lobbyMatch &&
          canonicalRoute.includes('/character')
        ) {
          navigate(canonicalRoute, { replace: true });
        }
      });
      return () => { active = false; };
    }
    if (location.pathname === '/' && entry.kind === 'seeded-session') {
      let active = true;
      void runtime.navigation.getCanonicalRoute().then((canonicalRoute) => {
        if (!active) return;
        if (canonicalRoute.startsWith('/sessions/')) {
          navigate(canonicalRoute, { replace: true });
        }
      });
      return () => { active = false; };
    }
    if (!/^\/campaigns\/[^/]+$/.test(location.pathname)) return;
    let active = true;
    void runtime.navigation.getCanonicalRoute().then((canonicalRoute) => {
      if (!active) return;
      if (canonicalRoute !== location.pathname) {
        navigate(canonicalRoute, { replace: true });
      }
    });
    return () => { active = false; };
  }, [characterMatch, entry.kind, joinMatch, lobbyMatch, location.pathname, navigate, player, runtime, sessionMatch]);

  useLayoutEffect(() => {
    if (/^\/sessions\//.test(location.pathname)) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [location.pathname, location.search, player]);

  if (player === undefined) {
    return <div className="boot-state" role="status">Открываем хронику…</div>;
  }

  if (sessionMatch && player) {
    return (
      <SessionWorkspacePage
        runtime={runtime}
        repositories={repositories}
        player={player}
        sessionId={sessionMatch[1]}
        navigate={navigate}
      />
    );
  }

  let content: ReactNode;
  if (location.pathname === '/') {
    content = <Home player={player} navigate={navigate} entry={entry} />;
  } else if (location.pathname === '/sign-in') {
    content = (
      <SignIn
        runtime={runtime}
        search={location.search}
        navigate={navigate}
        identities={resolvedIdentities}
        onSignedIn={setPlayer}
      />
    );
  } else if (joinMatch) {
    content = (
      <JoinInvitationPage
        runtime={runtime}
        inviteRef={decodeURIComponent(joinMatch[1])}
        player={player}
        navigate={navigate}
      />
    );
  } else if (location.pathname === '/campaigns/new' && player) {
    content = (
      <CampaignCreation
        runtime={runtime}
        repositories={repositories}
        playerId={player.playerId}
        search={location.search}
        navigate={navigate}
      />
    );
  } else if (characterMatch && player) {
    content = (
      <CharacterEntryPage
        runtime={runtime}
        repositories={repositories}
        campaignId={characterMatch[1]}
        player={player}
        navigate={navigate}
      />
    );
  } else if (lobbyMatch && player) {
    content = (
      <LobbyPage
        runtime={runtime}
        campaignId={lobbyMatch[1]}
        player={player}
        navigate={navigate}
      />
    );
  } else if (/^\/campaigns\/[^/]+$/.test(location.pathname) && player) {
    content = (
      <CampaignCenterPage
        runtime={runtime}
        campaignId={location.pathname.slice('/campaigns/'.length)}
        player={player}
        navigate={navigate}
      />
    );
  } else {
    content = (
      <section className="page-card narrow">
        <p className="eyebrow">Маршрут не найден</p>
        <h1>Здесь пока нет страницы</h1>
        <AppLink to="/" navigate={navigate}>Вернуться на главную</AppLink>
      </section>
    );
  }

  return <Shell player={player} navigate={navigate}>{content}</Shell>;
}

function Home({
  player,
  navigate,
  entry,
}: {
  player: CurrentPlayer | null;
  navigate: Navigate;
  entry: AppEntry;
}) {
  const [inviteCode, setInviteCode] = useState('');
  const primaryTo =
    entry.kind === 'seeded-session'
      ? `/sessions/${entry.sessionId}`
      : '/campaigns/new?step=basics';
  const primaryLabel =
    entry.kind === 'seeded-session' ? 'Открыть игровую сессию' : 'Создать кампанию';

  function openInvite(event: FormEvent) {
    event.preventDefault();
    const trimmed = inviteCode.trim();
    if (!trimmed) return;
    navigate(`/join/${encodeURIComponent(trimmed)}`);
  }

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Совместная повествовательная игра</p>
          <h1>Истории, которые помнят выбор</h1>
          <p className="lead">
            Создайте кампанию, пригласите друзей и храните подтверждённую хронику
            приключения в одном спокойном рабочем пространстве.
          </p>
          <div className="actions">
            <AppLink
              to={primaryTo}
              navigate={navigate}
              className="button primary"
            >
              {primaryLabel}
            </AppLink>
            <span className="secondary-note">
              {player
                ? `Вы вошли как ${player.displayName}`
                : entry.kind === 'seeded-session'
                  ? 'Вход потребуется перед продолжением'
                  : 'Вход потребуется перед созданием'}
            </span>
          </div>
        </div>
        <div className="chronicle-art" aria-hidden="true">
          <span className="moon" /><span className="tower" /><span className="path" />
        </div>
      </section>
      {entry.kind === 'create-campaign' && (
        <section className="join-strip" aria-label="Присоединение по приглашению">
          <div>
            <p className="eyebrow">Уже есть приглашение</p>
            <h2>Присоединиться по коду</h2>
            <p>Ссылка или короткий код сохранятся через mock-вход и вернутся к найденной кампании.</p>
          </div>
          <form className="join-code-form" onSubmit={openInvite}>
            <label htmlFor="invite-code">Код приглашения</label>
            <div className="join-code-row">
              <input
                id="invite-code"
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value)}
                placeholder="Q7K-4M2"
                autoComplete="off"
              />
              <button className="button primary" type="submit" disabled={!inviteCode.trim()}>
                Открыть приглашение
              </button>
            </div>
          </form>
        </section>
      )}
      <section className="feature-strip" aria-label="Возможности">
        <article><strong>Подтверждённая хроника</strong><span>Факты мира отдельно от черновиков</span></article>
        <article><strong>Одна кампания — одна команда</strong><span>Владелец остаётся полноценным игроком</span></article>
        <article><strong>Восстановимый путь</strong><span>Продолжайте с канонического этапа</span></article>
      </section>
    </>
  );
}

function safeReturnTo(search: string): string {
  const returnTo = new URLSearchParams(search).get('returnTo');
  if (!returnTo) return '/';
  if (/^\/campaigns\/new(?:\?step=(basics|atmosphere|situation))?$/.test(returnTo)) {
    return returnTo;
  }
  if (/^\/join\/[^/]+$/.test(returnTo)) return returnTo;
  if (/^\/campaigns\/[^/]+\/character$/.test(returnTo)) return returnTo;
  if (/^\/campaigns\/[^/]+\/lobby$/.test(returnTo)) return returnTo;
  if (/^\/campaigns\/[^/]+$/.test(returnTo)) return returnTo;
  if (/^\/sessions\/[^/]+$/.test(returnTo)) return returnTo;
  return '/';
}

function SignIn({
  runtime,
  search,
  navigate,
  identities,
  onSignedIn,
}: {
  runtime: FrontendRuntime;
  search: string;
  navigate: Navigate;
  identities: MockIdentityOption[];
  onSignedIn: (player: CurrentPlayer) => void;
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const returnTo = safeReturnTo(search);
  const prefersInvitee = returnTo.startsWith('/join/');
  const orderedIdentities = prefersInvitee
    ? [...identities].sort((left, right) => Number(right.identityId === 'invitee') - Number(left.identityId === 'invitee'))
    : identities;

  async function signIn(identityId: string) {
    setPendingId(identityId);
    const player = await runtime.access.signInMock({ identityId });
    onSignedIn(player);
    const canonicalRoute = await runtime.navigation.getCanonicalRoute();
    navigate(returnTo === '/' ? canonicalRoute : returnTo, { replace: true });
  }

  return (
    <section className="page-card narrow sign-in-card">
      <p className="eyebrow">Демо-доступ</p>
      <h1>Mock-вход</h1>
      <p>
        {returnTo.startsWith('/join/')
          ? 'После входа вернём вас к приглашению и проверим его ещё раз.'
          : 'Выберите тестовую личность. Реальная авторизация появится за тем же портом доступа.'}
      </p>
      {orderedIdentities.map((identity) => (
        <button
          key={identity.identityId}
          className="identity-card"
          type="button"
          aria-label={`Войти как ${identity.displayName}`}
          onClick={() => void signIn(identity.identityId)}
          disabled={pendingId !== null}
        >
          <span className="avatar" aria-hidden="true">{identity.displayName.slice(0, 1)}</span>
          <span><strong>{identity.displayName}</strong><small>{identity.subtitle}</small></span>
          <span className="identity-action">
            {pendingId === identity.identityId ? 'Входим…' : `Войти как ${identity.displayName}`}
          </span>
        </button>
      ))}
      <p className="privacy-note">Mock-вход хранится только в локальном сценарии этого браузера.</p>
    </section>
  );
}

const steps = ['basics', 'atmosphere', 'situation'] as const;
type CreationStep = (typeof steps)[number];

function stepFrom(search: string): CreationStep {
  const step = new URLSearchParams(search).get('step');
  return steps.includes(step as CreationStep) ? (step as CreationStep) : 'basics';
}

function CampaignCreation({
  runtime,
  repositories,
  playerId,
  search,
  navigate,
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
  playerId: string;
  search: string;
  navigate: Navigate;
}) {
  const step = stepFrom(search);
  const [draft, setDraft] = useState<CampaignDraft>(createCampaignDraft);
  const [issues, setIssues] = useState<CampaignDraftIssues>({});
  const [commandId, setCommandId] = useState<string>(() => crypto.randomUUID());
  const [commandState, setCommandState] = useState<'draft' | 'submitting' | 'accepted' | 'rejected' | 'outcome-unknown'>('draft');
  const [repositoryReady, setRepositoryReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  useLayoutEffect(() => {
    if (!repositoryReady) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [repositoryReady, reviewing, step]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      repositories.campaignCreationDrafts.load(playerId),
      repositories.pendingCampaignCommands.load(playerId),
    ]).then(async ([record, pending]) => {
      if (!active) return;
      const restoredDraft = record?.draft ?? createCampaignDraft();
      const restoredCommandId = pending?.commandId ?? record?.commandId ?? crypto.randomUUID();
      setDraft(restoredDraft);
      setCommandId(restoredCommandId);

      if (!record) {
        await repositories.campaignCreationDrafts.save(
          createCampaignDraftRecord(playerId, restoredCommandId, restoredDraft),
        );
      }

      if (!pending) return;
      setReviewing(true);
      setCommandState(pending.state);
      setRepositoryReady(true);
      if (step !== 'situation') navigate('/campaigns/new?step=situation', { replace: true });
      const result = await runtime.campaigns.lookupCommand(pending.commandId);
      if (!active) return;
      if (result.kind === 'confirmed') {
        await Promise.all([
          repositories.campaignCreationDrafts.remove(playerId),
          repositories.pendingCampaignCommands.remove(playerId),
        ]);
        navigate(`/campaigns/${result.campaignId}`, { replace: true });
      } else if (result.kind === 'rejected') {
        const nextCommandId = crypto.randomUUID();
        await repositories.pendingCampaignCommands.remove(playerId);
        await repositories.campaignCreationDrafts.save(
          createCampaignDraftRecord(playerId, nextCommandId, restoredDraft),
        );
        setCommandId(nextCommandId);
        setCommandState('rejected');
      } else if (result.kind === 'accepted') {
        setCommandState('accepted');
        await repositories.pendingCampaignCommands.save(
          createPendingCampaignCommand(playerId, pending.commandId, 'accepted'),
        );
      } else {
        setCommandState('outcome-unknown');
      }
    }).catch(() => {
      if (active) setStorageProblem(true);
    }).finally(() => {
      if (active) setRepositoryReady(true);
    });
    return () => {
      active = false;
    };
  }, [navigate, playerId, repositories, runtime]);

  function update<K extends keyof CampaignDraft>(field: K, value: CampaignDraft[K]) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    void repositories.campaignCreationDrafts
      .save(createCampaignDraftRecord(playerId, commandId, next))
      .catch(() => setStorageProblem(true));
    setIssues((current) => ({ ...current, [field]: undefined }));
  }

  function go(to: CreationStep) {
    setReviewing(false);
    navigate(`/campaigns/new?step=${to}`);
  }

  function continueFromBasics(event: FormEvent) {
    event.preventDefault();
    const allIssues = validateCampaignDraft(draft);
    const nextIssues = { name: allIssues.name, maxPlayers: allIssues.maxPlayers };
    setIssues(nextIssues);
    if (!nextIssues.name && !nextIssues.maxPlayers) go('atmosphere');
    else focusFirstInvalid();
  }

  function continueFromAtmosphere(event: FormEvent) {
    event.preventDefault();
    const allIssues = validateCampaignDraft(draft);
    const nextIssues = { tone: allIssues.tone, contentLimits: allIssues.contentLimits };
    setIssues(nextIssues);
    if (!nextIssues.tone && !nextIssues.contentLimits) go('situation');
    else focusFirstInvalid();
  }

  function continueFromSituation(event: FormEvent) {
    event.preventDefault();
    const allIssues = validateCampaignDraft(draft);
    setIssues({ initialSituation: allIssues.initialSituation });
    if (!allIssues.initialSituation) setReviewing(true);
    else focusFirstInvalid();
  }

  async function submitCampaign() {
    if (storageProblem || commandState === 'submitting' || commandState === 'accepted' || commandState === 'outcome-unknown') return;
    const allIssues = validateCampaignDraft(draft);
    if (Object.keys(allIssues).length > 0) {
      setIssues(allIssues);
      go(allIssues.name || allIssues.maxPlayers ? 'basics' : allIssues.tone || allIssues.contentLimits ? 'atmosphere' : 'situation');
      return;
    }

    setCommandState('submitting');
    try {
      await repositories.pendingCampaignCommands.save(
        createPendingCampaignCommand(playerId, commandId, 'submitting'),
      );
    } catch {
      setStorageProblem(true);
      setCommandState('rejected');
      return;
    }
    let result = await runtime.campaigns.createCampaign({ commandId, payload: draft });
    if (result.kind === 'accepted') {
      setCommandState('accepted');
      try {
        await repositories.pendingCampaignCommands.save(
          createPendingCampaignCommand(playerId, commandId, 'accepted'),
        );
      } catch {
        setStorageProblem(true);
      }
      const confirmedResult = await runtime.campaigns.lookupCommand(commandId);
      if (confirmedResult.kind === 'unknown') {
        setCommandState('outcome-unknown');
        return;
      }
      result = confirmedResult;
    }
    if (result.kind === 'confirmed') {
      await Promise.all([
        repositories.campaignCreationDrafts.remove(playerId),
        repositories.pendingCampaignCommands.remove(playerId),
      ]);
      navigate(`/campaigns/${result.campaignId}`, { replace: true });
    } else if (result.kind === 'rejected') {
      await repositories.pendingCampaignCommands.remove(playerId);
      const nextCommandId = crypto.randomUUID();
      setCommandState('rejected');
      setCommandId(nextCommandId);
      await repositories.campaignCreationDrafts.save(
        createCampaignDraftRecord(playerId, nextCommandId, draft),
      );
    }
  }

  if (!repositoryReady) {
    return <div className="boot-state" role="status">Восстанавливаем черновик…</div>;
  }

  return (
    <section className="creation-layout">
      <aside className="creation-sidebar">
        <p className="eyebrow">Новая кампания</p>
        <ol>
          <Step active={step === 'basics'} done={steps.indexOf(step) > 0} number="01" label="Основа" />
          <Step active={step === 'atmosphere'} done={steps.indexOf(step) > 1} number="02" label="Тон и границы" />
          <Step active={step === 'situation'} done={reviewing} number="03" label="Завязка и проверка" />
        </ol>
        <p className="sidebar-note">Кампания изменится только после подтверждения последнего шага.</p>
      </aside>
      <div className="creation-card">
        {storageProblem && <div className="command-state rejected" role="alert"><strong>Локальное хранилище недоступно.</strong> Создание заблокировано, чтобы не отправить команду без восстановимого черновика.</div>}
        {step === 'basics' && (
          <form onSubmit={continueFromBasics} noValidate>
            <p className="step-count">Шаг 1 из 3</p><h1>Основа кампании</h1>
            <p className="form-intro">Название и правила можно уточнить позже в центре кампании.</p>
            <Field label="Название кампании" issue={issues.name}>
              <input autoFocus value={draft.name} onChange={(event) => update('name', event.target.value)} aria-invalid={Boolean(issues.name)} />
            </Field>
            <div className="field-grid">
              <Field label="Максимум игроков" issue={issues.maxPlayers}>
                <input type="number" min="2" max="8" value={draft.maxPlayers} onChange={(event) => update('maxPlayers', Number(event.target.value))} aria-invalid={Boolean(issues.maxPlayers)} />
              </Field>
              <Field label="Версия правил">
                <select value={draft.rulesVersion} onChange={(event) => update('rulesVersion', event.target.value as CampaignDraft['rulesVersion'])}>
                  <option value="dw-classic">Dungeon World · классика</option>
                  <option value="dw-revised">Dungeon World · обновлённая</option>
                </select>
              </Field>
            </div>
            <FormActions><span /><button className="button primary" type="submit">Продолжить</button></FormActions>
          </form>
        )}
        {step === 'atmosphere' && (
          <form onSubmit={continueFromAtmosphere} noValidate>
            <p className="step-count">Шаг 2 из 3</p><h1>Тон и границы</h1>
            <p className="form-intro">Безопасные исходные договорённости уже заполнены — измените их вместе с группой.</p>
            <Field label="Тон приключения" issue={issues.tone}>
              <input autoFocus value={draft.tone} onChange={(event) => update('tone', event.target.value)} aria-invalid={Boolean(issues.tone)} />
            </Field>
            <Field label="Ограничения контента" issue={issues.contentLimits}>
              <textarea rows={4} value={draft.contentLimits} onChange={(event) => update('contentLimits', event.target.value)} aria-invalid={Boolean(issues.contentLimits)} />
            </Field>
            <FormActions><button className="button ghost" type="button" onClick={() => go('basics')}>Назад</button><button className="button primary" type="submit">Продолжить</button></FormActions>
          </form>
        )}
        {step === 'situation' && !reviewing && (
          <form onSubmit={continueFromSituation} noValidate>
            <p className="step-count">Шаг 3 из 3</p><h1>Начальная ситуация</h1>
            <p className="form-intro">Дайте группе конкретную угрозу, место или вопрос, с которого начнётся первая сессия.</p>
            <Field label="Что происходит в начале?" issue={issues.initialSituation}>
              <textarea autoFocus rows={7} value={draft.initialSituation} onChange={(event) => update('initialSituation', event.target.value)} aria-invalid={Boolean(issues.initialSituation)} />
            </Field>
            <FormActions><button className="button ghost" type="button" onClick={() => go('atmosphere')}>Назад</button><button className="button primary" type="submit">Проверить</button></FormActions>
          </form>
        )}
        {step === 'situation' && reviewing && (
          <div>
            <p className="step-count">Шаг 3 из 3 · проверка</p><h1>Проверьте кампанию</h1>
            <p className="form-intro">До подтверждения это только черновик и он не меняет состояние кампании.</p>
            {commandState === 'submitting' && <div className="command-state pending" role="status">Создаём кампанию и ждём подтверждения runtime…</div>}
            {commandState === 'accepted' && <div className="command-state accepted" role="status">Команда принята. Ждём подтверждённое событие…</div>}
            {commandState === 'rejected' && <div className="command-state rejected" role="alert"><strong>Кампанию сейчас создать не удалось.</strong> Черновик сохранён на экране — проверьте данные и повторите вручную.</div>}
            {commandState === 'outcome-unknown' && <div className="command-state rejected" role="alert"><strong>Исход команды пока неизвестен.</strong> Повтор не отправлен. Перезагрузите страницу, чтобы снова проверить подтверждение.</div>}
            <dl className="review-list">
              <Review label="Название" value={draft.name} />
              <Review label="Игроков" value={`До ${draft.maxPlayers}`} />
              <Review label="Правила" value={draft.rulesVersion === 'dw-classic' ? 'Dungeon World · классика' : 'Dungeon World · обновлённая'} />
              <Review label="Тон" value={draft.tone} />
              <Review label="Границы" value={draft.contentLimits} />
              <Review label="Завязка" value={draft.initialSituation} />
            </dl>
            <FormActions><button className="button ghost" type="button" onClick={() => setReviewing(false)} disabled={commandState === 'submitting' || commandState === 'accepted' || commandState === 'outcome-unknown'}>Назад</button><button className="button primary" type="button" onClick={() => void submitCampaign()} disabled={storageProblem || commandState === 'submitting' || commandState === 'accepted' || commandState === 'outcome-unknown'}>{commandState === 'submitting' ? 'Создаём…' : commandState === 'accepted' ? 'Ожидаем подтверждение…' : 'Создать кампанию'}</button></FormActions>
          </div>
        )}
      </div>
    </section>
  );
}

function Step({ active, done, number, label }: { active: boolean; done: boolean; number: string; label: string }) {
  return <li className={active ? 'active' : done ? 'done' : ''}><span>{done ? '✓' : number}</span>{label}</li>;
}

function Field({ label, issue, children }: { label: string; issue?: string; children: ReactElement }) {
  const issueId = useId();
  const control = cloneElement(children, {
    ...(issue ? { 'aria-describedby': issueId, 'aria-invalid': true } : { 'aria-invalid': false }),
  } as Record<string, string | boolean>);
  return <div className="field"><label><span>{label}</span>{control}</label>{issue && <small id={issueId} className="field-error">{issue}</small>}</div>;
}

function FormActions({ children }: { children: ReactNode }) {
  return <div className="form-actions">{children}</div>;
}

function Review({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function focusFirstInvalid() {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}

function JoinInvitationPage({
  runtime,
  inviteRef,
  player,
  navigate,
}: {
  runtime: FrontendRuntime;
  inviteRef: string;
  player: CurrentPlayer | null;
  navigate: Navigate;
}) {
  const [preview, setPreview] = useState<InvitationPreview | undefined>();
  const [commandState, setCommandState] = useState<'idle' | 'submitting' | 'accepted' | 'rejected'>('idle');
  const [rejectedMessage, setRejectedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPreview(undefined);
    void runtime.campaigns.previewInvitation(inviteRef).then((value) => {
      if (active) setPreview(value);
    });
    return () => { active = false; };
  }, [inviteRef, player, runtime]);

  useLayoutEffect(() => {
    if (!preview) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [preview, player, commandState]);

  async function confirmJoin() {
    if (!player || !preview || preview.status !== 'available') return;
    setCommandState('submitting');
    setRejectedMessage(null);
    const commandId = crypto.randomUUID();
    const accepted = await runtime.campaigns.joinCampaign({ commandId, inviteRef });
    if (accepted.kind === 'rejected') {
      setCommandState('rejected');
      setRejectedMessage(invitationProblemMessage(accepted.problem.code));
      const refreshed = await runtime.campaigns.previewInvitation(inviteRef);
      setPreview(refreshed);
      return;
    }
    setCommandState('accepted');
    const confirmed = await runtime.campaigns.lookupJoinCommand(commandId);
    if (confirmed.kind === 'confirmed') {
      navigate(`/campaigns/${confirmed.campaignId}/character`, { replace: true });
      return;
    }
    if (confirmed.kind === 'rejected') {
      setCommandState('rejected');
      setRejectedMessage(invitationProblemMessage(confirmed.problem.code));
      const refreshed = await runtime.campaigns.previewInvitation(inviteRef);
      setPreview(refreshed);
      return;
    }
    setCommandState('rejected');
    setRejectedMessage('Не удалось подтвердить присоединение. Попробуйте ещё раз.');
  }

  if (!preview) {
    return <div className="boot-state" role="status">Проверяем приглашение…</div>;
  }

  const blocked = preview.status !== 'available' && preview.status !== 'already-member';
  const title = 'campaignName' in preview ? preview.campaignName : 'Приглашение недоступно';

  return (
    <section className="page-card narrow join-card">
      <p className="eyebrow">Приглашение · {preview.inviteRef}</p>
      <h1>{title}</h1>
      <InvitationStatus preview={preview} player={player} />
      {rejectedMessage && <div className="notice danger" role="alert"><strong>{rejectedMessage}</strong></div>}
      {commandState === 'accepted' && (
        <div className="notice accent" role="status"><strong>Команда принята</strong><span>Подтверждаем участие…</span></div>
      )}
      {!player && preview.status === 'available' && (
        <button
          className="button primary"
          type="button"
          onClick={() => navigate(`/sign-in?returnTo=${encodeURIComponent(`/join/${preview.inviteRef}`)}`)}
        >
          Продолжить со входом
        </button>
      )}
      {player && preview.status === 'available' && (
        <button
          className="button primary"
          type="button"
          disabled={commandState === 'submitting' || commandState === 'accepted'}
          onClick={() => void confirmJoin()}
        >
          {commandState === 'submitting' || commandState === 'accepted' ? 'Присоединяем…' : 'Подтвердить присоединение'}
        </button>
      )}
      {player && preview.status === 'already-member' && (
        <button
          className="button primary"
          type="button"
          onClick={() => void runtime.navigation.getCanonicalRoute().then((route) => navigate(route, { replace: true }))}
        >
          Перейти к кампании
        </button>
      )}
      {blocked && (
        <AppLink to="/" navigate={navigate} className="button secondary">Вернуться на главную</AppLink>
      )}
    </section>
  );
}

function InvitationStatus({
  preview,
  player,
}: {
  preview: InvitationPreview;
  player: CurrentPlayer | null;
}) {
  if (preview.status === 'invalid') {
    return (
      <div className="notice danger" role="status">
        <strong>Код не найден</strong>
        <span>Проверьте шесть символов или попросите новую ссылку. Введённое значение осталось в адресе.</span>
      </div>
    );
  }
  if (preview.status === 'revoked') {
    return (
      <div className="notice danger" role="status">
        <strong>Приглашение отозвано</strong>
        <span>Владелец кампании закрыл этот код. Попросите новое приглашение.</span>
      </div>
    );
  }
  if (preview.status === 'unavailable') {
    return (
      <div className="notice warning" role="status">
        <strong>Приглашение сейчас недоступно</strong>
        <span>Кампания временно не принимает участников. Попробуйте позже.</span>
      </div>
    );
  }
  if (preview.status === 'full') {
    return (
      <>
        <div className="invite-summary" aria-label="Превью кампании">
          <div><span>Кампания</span><strong>{preview.campaignName}</strong></div>
          <div><span>Владелец кампании</span><strong>{preview.ownerDisplayName}</strong></div>
          <div><span>Правила</span><strong>Dungeon World · {preview.rulesVersion === 'dw-classic' ? 'классика' : preview.rulesVersion}</strong></div>
          <div><span>Свободно</span><strong>0 из {preview.maxPlayers} мест</strong></div>
        </div>
        <div className="notice warning" role="status">
          <strong>В кампании нет свободных мест</strong>
          <span>Владелец может увеличить лимит или прислать приглашение позже. Вход не создаст участие.</span>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="lead">Приключение о долгах, старых печатях и людях, которым всё ещё можно доверять.</p>
      <div className="invite-summary" aria-label="Превью кампании">
        <div><span>Владелец кампании</span><strong>{preview.ownerDisplayName}</strong></div>
        <div><span>Правила</span><strong>Dungeon World · {preview.rulesVersion === 'dw-classic' ? 'классика' : preview.rulesVersion}</strong></div>
        <div><span>Свободно</span><strong>{preview.openSeats} из {preview.maxPlayers} мест</strong></div>
      </div>
      {preview.status === 'already-member' && (
        <div className="notice accent" role="status">
          <strong>Вы уже участвуете</strong>
          <span>Откроем канонический этап вашей кампании.</span>
        </div>
      )}
      {player && preview.status === 'available' && (
        <div className="notice accent" role="status">
          <strong>Вы вошли как {player.displayName}</strong>
          <span>Приглашение проверено повторно. Присоединение создаст ваше участие, но ещё не персонажа.</span>
        </div>
      )}
    </>
  );
}

function invitationProblemMessage(code: string): string {
  switch (code) {
    case 'invitation.invalid':
      return 'Код приглашения не найден.';
    case 'invitation.revoked':
      return 'Это приглашение отозвано.';
    case 'invitation.full':
      return 'В кампании больше нет свободных мест.';
    case 'invitation.unavailable':
      return 'Приглашение сейчас недоступно.';
    case 'invitation.already-member':
      return 'Вы уже участвуете в этой кампании.';
    case 'invitation.join.unavailable':
      return 'Присоединиться сейчас не удалось.';
    default:
      return 'Не удалось присоединиться по приглашению.';
  }
}

function CharacterEntryPage({
  runtime,
  repositories,
  campaignId,
  player,
  navigate,
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
  campaignId: string;
  player: CurrentPlayer;
  navigate: Navigate;
}) {
  const [campaign, setCampaign] = useState<CampaignCenter | null>();
  const [draft, setDraft] = useState<CharacterDraft>(createCharacterDraft);
  const [issues, setIssues] = useState<CharacterDraftIssues>({});
  const [commandId, setCommandId] = useState<string>(() => crypto.randomUUID());
  const [commandState, setCommandState] = useState<
    'draft' | 'submitting' | 'accepted' | 'rejected' | 'outcome-unknown' | 'completed'
  >('draft');
  const [ready, setReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useLayoutEffect(() => {
    if (!ready) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [ready, commandState]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [center, remoteDraft, localRecord, pending] = await Promise.all([
          runtime.campaignCenter.getCampaignCenter(campaignId),
          runtime.character.getDraft(campaignId),
          repositories.characterDrafts.load(player.playerId, campaignId),
          repositories.pendingCharacterCommands.load(player.playerId, campaignId),
        ]);
        if (!active) return;
        setCampaign(center);

        if (remoteDraft.status === 'completed') {
          setDraft(remoteDraft.draft);
          setCommandState('completed');
          setReady(true);
          return;
        }

        const restoredDraft =
          remoteDraft.revision > 0 ? remoteDraft.draft : localRecord?.draft ?? remoteDraft.draft;
        const restoredCommandId =
          pending?.commandId ?? localRecord?.commandId ?? crypto.randomUUID();
        setDraft(restoredDraft);
        setCommandId(restoredCommandId);

        if (!localRecord || remoteDraft.revision > 0) {
          await repositories.characterDrafts.save(
            createCharacterDraftRecord(
              player.playerId,
              campaignId,
              restoredCommandId,
              restoredDraft,
            ),
          );
        }
        if (remoteDraft.revision === 0 && (localRecord?.draft.name.trim() || localRecord?.draft.look.trim() || localRecord?.draft.bond.trim())) {
          await runtime.character.saveDraft({
            commandId: crypto.randomUUID(),
            campaignId,
            payload: restoredDraft,
          });
        }

        if (pending) {
          setCommandState(pending.state);
          const result = await runtime.character.lookupCompleteCommand(pending.commandId);
          if (!active) return;
          if (result.kind === 'confirmed') {
            await Promise.all([
              repositories.characterDrafts.remove(player.playerId, campaignId),
              repositories.pendingCharacterCommands.remove(player.playerId, campaignId),
            ]);
            setCommandState('completed');
            navigate(`/campaigns/${campaignId}`, { replace: true });
            return;
          }
          if (result.kind === 'rejected') {
            const nextCommandId = crypto.randomUUID();
            await repositories.pendingCharacterCommands.remove(player.playerId, campaignId);
            await repositories.characterDrafts.save(
              createCharacterDraftRecord(
                player.playerId,
                campaignId,
                nextCommandId,
                restoredDraft,
              ),
            );
            setCommandId(nextCommandId);
            setCommandState('rejected');
          } else if (result.kind === 'accepted') {
            setCommandState('accepted');
          } else {
            setCommandState('outcome-unknown');
          }
        } else if (localRecord?.draft.name || localRecord?.draft.look || localRecord?.draft.bond) {
          setDraftNotice('Черновик восстановлен. Можно продолжить с того же места.');
        }
      } catch {
        if (active) setCampaign(null);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [campaignId, navigate, player.playerId, repositories, runtime]);

  function update<K extends keyof CharacterDraft>(field: K, value: CharacterDraft[K]) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    setDraftNotice(null);
    void repositories.characterDrafts
      .save(createCharacterDraftRecord(player.playerId, campaignId, commandId, next))
      .catch(() => setStorageProblem(true));
    void runtime.character
      .saveDraft({
        commandId: crypto.randomUUID(),
        campaignId,
        payload: next,
      })
      .catch(() => undefined);
    setIssues((current) => ({ ...current, [field]: undefined }));
  }

  async function syncDraft(next: CharacterDraft = draft) {
    await runtime.character.saveDraft({
      commandId: crypto.randomUUID(),
      campaignId,
      payload: next,
    });
  }

  async function submitCharacter(event: FormEvent) {
    event.preventDefault();
    if (
      storageProblem ||
      commandState === 'submitting' ||
      commandState === 'accepted' ||
      commandState === 'outcome-unknown' ||
      commandState === 'completed'
    ) {
      return;
    }

    const nextIssues = validateCharacterDraft(draft);
    setIssues(nextIssues);
    if (Object.keys(nextIssues).length > 0) {
      focusFirstInvalid();
      return;
    }

    setCommandState('submitting');
    await syncDraft(draft);
    await repositories.pendingCharacterCommands.save(
      createPendingCharacterCommand(player.playerId, campaignId, commandId, 'submitting'),
    );

    let result = await runtime.character.complete({
      commandId,
      campaignId,
      payload: draft,
    });
    if (result.kind === 'accepted') {
      setCommandState('accepted');
      await repositories.pendingCharacterCommands.save(
        createPendingCharacterCommand(player.playerId, campaignId, commandId, 'accepted'),
      );
      const lookedUp = await runtime.character.lookupCompleteCommand(commandId);
      if (lookedUp.kind === 'unknown') {
        setCommandState('outcome-unknown');
        return;
      }
      result = lookedUp;
    }

    if (result.kind === 'confirmed') {
      await Promise.all([
        repositories.characterDrafts.remove(player.playerId, campaignId),
        repositories.pendingCharacterCommands.remove(player.playerId, campaignId),
      ]);
      setCommandState('completed');
      const isOwner = campaign?.ownerId === player.playerId;
      navigate(
        isOwner
          ? `/campaigns/${campaignId}`
          : `/campaigns/${campaignId}/lobby`,
        { replace: true },
      );
      return;
    }

    if (result.kind === 'rejected') {
      const nextCommandId = crypto.randomUUID();
      await repositories.pendingCharacterCommands.remove(player.playerId, campaignId);
      await repositories.characterDrafts.save(
        createCharacterDraftRecord(player.playerId, campaignId, nextCommandId, draft),
      );
      setCommandId(nextCommandId);
      setCommandState('rejected');
      if (result.problem.fieldIssues?.length) {
        const fieldIssues: CharacterDraftIssues = {};
        for (const issue of result.problem.fieldIssues) {
          if (issue.path in draft) {
            fieldIssues[issue.path as keyof CharacterDraft] =
              validateCharacterDraft(draft)[issue.path as keyof CharacterDraft];
          }
        }
        setIssues(fieldIssues);
      }
      return;
    }

    setCommandState('outcome-unknown');
  }

  if (!ready || campaign === undefined) {
    return <div className="boot-state" role="status">Открываем точку зрения участника…</div>;
  }
  if (campaign === null) {
    return (
      <section className="page-card narrow">
        <h1>Нет доступа</h1>
        <p>Эта кампания недоступна для вашей mock-личности.</p>
        <AppLink to="/" navigate={navigate}>На главную</AppLink>
      </section>
    );
  }

  if (commandState === 'completed') {
    return (
      <section className="page-card narrow character-entry">
        <p className="eyebrow">Подтверждённый персонаж</p>
        <h1>{draft.name}</h1>
        <p className="lead">
          Персонаж завершён и сохранён в подтверждённом состоянии кампании «{campaign.name}».
        </p>
        <dl className="character-sheet">
          <Review label="Класс" value={characterClassLabel(draft.characterClass)} />
          <Review label="Облик" value={draft.look} />
          <Review label="Связь" value={draft.bond} />
        </dl>
        <AppLink to={`/campaigns/${campaignId}`} navigate={navigate} className="button primary">
          Открыть центр кампании
        </AppLink>
      </section>
    );
  }

  const busy =
    commandState === 'submitting' ||
    commandState === 'accepted' ||
    commandState === 'outcome-unknown';

  return (
    <section className="page-card narrow character-entry">
      <p className="eyebrow">Точка зрения участника</p>
      <h1>Создание персонажа</h1>
      <p className="lead">
        Вы присоединились к кампании «{campaign.name}» как {player.displayName}.
        Следующий этап — создать одного персонажа.
      </p>
      <div className="invite-summary" aria-label="Участие">
        <div><span>Кампания</span><strong>{campaign.name}</strong></div>
        <div><span>Владелец</span><strong>{campaign.ownerDisplayName}</strong></div>
        <div><span>Участников</span><strong>{campaign.memberIds.length} из {campaign.maxPlayers}</strong></div>
      </div>
      {draftNotice && (
        <div className="command-state accepted" role="status">{draftNotice}</div>
      )}
      {storageProblem && (
        <div className="command-state rejected" role="alert">
          Локальное сохранение черновика недоступно. Подтверждённые данные runtime всё ещё читаются.
        </div>
      )}
      {commandState === 'submitting' && (
        <div className="command-state pending" role="status">
          Завершаем персонажа и ждём подтверждения runtime…
        </div>
      )}
      {commandState === 'accepted' && (
        <div className="command-state accepted" role="status">
          Команда принята. Ждём подтверждённое событие…
        </div>
      )}
      {commandState === 'rejected' && (
        <div className="command-state rejected" role="alert">
          <strong>Персонажа сейчас завершить не удалось.</strong> Черновик сохранён — исправьте поля и повторите.
        </div>
      )}
      {commandState === 'outcome-unknown' && (
        <div className="command-state rejected" role="alert">
          <strong>Исход команды пока неизвестен.</strong> Перезагрузите страницу, чтобы снова проверить подтверждение.
        </div>
      )}
        <form
          className="character-form"
          onSubmit={(event) => void submitCharacter(event)}
          onBlur={() => {
            void syncDraft(draftRef.current).catch(() => undefined);
          }}
        >
        <Field label="Имя персонажа" issue={issues.name}>
          <input
            autoFocus
            value={draft.name}
            onChange={(event) => update('name', event.target.value)}
            aria-invalid={Boolean(issues.name)}
            disabled={busy}
          />
        </Field>
        <Field label="Класс" issue={issues.characterClass}>
          <select
            value={draft.characterClass}
            onChange={(event) =>
              update('characterClass', event.target.value as CharacterDraft['characterClass'])
            }
            aria-invalid={Boolean(issues.characterClass)}
            disabled={busy}
          >
            {CHARACTER_CLASS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Облик" issue={issues.look}>
          <input
            value={draft.look}
            onChange={(event) => update('look', event.target.value)}
            aria-invalid={Boolean(issues.look)}
            disabled={busy}
          />
        </Field>
        <Field label="Что привело вас в историю?" issue={issues.bond}>
          <textarea
            rows={3}
            value={draft.bond}
            onChange={(event) => update('bond', event.target.value)}
            aria-invalid={Boolean(issues.bond)}
            disabled={busy}
          />
        </Field>
        <p className="consequence">
          Черновик сохраняется для вас и этой кампании. Завершение создаёт подтверждённое состояние персонажа.
        </p>
        <FormActions>
          <AppLink
            to={`/campaigns/${campaignId}`}
            navigate={navigate}
            className="button secondary"
          >
            Открыть центр кампании
          </AppLink>
          <button className="button primary" type="submit" disabled={storageProblem || busy}>
            {commandState === 'submitting' || commandState === 'accepted'
              ? 'Завершаем…'
              : 'Завершить персонажа'}
          </button>
        </FormActions>
      </form>
    </section>
  );
}

function CampaignCenterPage({
  runtime,
  campaignId,
  player,
  navigate,
}: {
  runtime: FrontendRuntime;
  campaignId: string;
  player: CurrentPlayer;
  navigate: Navigate;
}) {
  const [campaign, setCampaign] = useState<CampaignCenter | null>();

  useEffect(() => {
    let active = true;
    void runtime.campaignCenter.getCampaignCenter(campaignId).then(
      (value) => active && setCampaign(value),
      () => active && setCampaign(null),
    );
    return () => { active = false; };
  }, [campaignId, runtime]);

  useLayoutEffect(() => {
    if (!campaign) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [campaign]);

  if (campaign === undefined) return <div className="boot-state" role="status">Загружаем подтверждённый центр…</div>;
  if (campaign === null) return <section className="page-card narrow"><h1>Кампания не найдена</h1></section>;

  const isOwner = campaign.ownerId === player.playerId;
  const invitation = campaign.invitations[0];
  const ownProgress = campaign.characterProgress[player.playerId];
  const hasCharacter = Boolean(ownProgress?.hasCharacter);
  const canCreateCharacter = campaign.capabilities.canCreateCharacter && !hasCharacter;

  return (
    <section className="campaign-center">
      <div className="center-heading">
        <div>
          <p className="eyebrow">Центр подготовки</p>
          <h1>{campaign.name}</h1>
          <p className="lead">Первая глава начинается с подготовки группы.</p>
        </div>
        <span className="confirmed-badge"><span aria-hidden="true">✓</span>Подтверждено</span>
      </div>
      <ul className="campaign-meta" aria-label="Сведения о кампании">
        <li><span>Этап</span><strong>Подготовка</strong></li>
        <li><span>Мест в группе</span><strong>{campaign.maxPlayers}</strong></li>
        <li><span>Тон</span><strong>{campaign.tone}</strong></li>
        <li>
          <span>Владелец</span>
          <strong>{isOwner ? 'Вы · владелец и участник' : campaign.ownerDisplayName}</strong>
        </li>
      </ul>
      <div className="campaign-banner" aria-hidden="true">
        <span className="banner-embers" />
        <span className="banner-ridge" />
        <span className="banner-tower" />
      </div>
      <div className="center-grid">
        <article className="center-primary">
          <p className="card-kicker">Следующий шаг</p>
          <h2>{hasCharacter ? 'Соберите группу' : 'Соберите героев'}</h2>
          <p>
            {hasCharacter
              ? `Ваш персонаж ${ownProgress?.character?.name ?? ''} готов. Пригласите игроков или дождитесь лобби.`
              : 'Создайте своего персонажа или пригласите игроков. Владелец кампании остаётся участником группы.'}
          </p>
          <ol className="prep-checklist">
            <li className="done">Кампания подтверждена runtime</li>
            <li className={hasCharacter ? 'done' : undefined}>
              {hasCharacter
                ? `Персонаж ${ownProgress?.character?.name} · ${characterClassLabel(ownProgress!.character!.characterClass)}`
                : 'Создать персонажа'}
            </li>
            <li className={invitation ? 'done' : undefined}>Пригласить игроков</li>
          </ol>
          {!canCreateCharacter ? null : (
            <AppLink
              to={`/campaigns/${campaignId}/character`}
              navigate={navigate}
              className="button primary"
            >
              Создать персонажа
            </AppLink>
          )}
          {campaign.capabilities.canOpenLobby ? (
            <AppLink
              to={`/campaigns/${campaignId}/lobby`}
              navigate={navigate}
              className={canCreateCharacter ? 'button' : 'button primary'}
            >
              Перейти в лобби
            </AppLink>
          ) : null}
          {invitation && campaign.capabilities.canManageInvitations && (
            <div className="invite-share" aria-label="Действующее приглашение">
              <p className="card-kicker">Приглашение</p>
              <p>Код <strong>{invitation.shortCode}</strong></p>
              <p>Ссылка <code>{invitation.linkPath}</code></p>
            </div>
          )}
        </article>
        <aside className="campaign-facts">
          <h2>О кампании</h2>
          <dl>
            <Review label="Этап" value="Подготовка" />
            <Review label="Мест в группе" value={String(campaign.maxPlayers)} />
            <Review label="Тон" value={campaign.tone} />
            <Review label="Начальная ситуация" value={campaign.initialSituation} />
          </dl>
        </aside>
      </div>
    </section>
  );
}

function LobbyPage({
  runtime,
  campaignId,
  player,
  navigate,
}: {
  runtime: FrontendRuntime;
  campaignId: string;
  player: CurrentPlayer;
  navigate: Navigate;
}) {
  const [lobby, setLobby] = useState<LobbyView | null>();
  const [busy, setBusy] = useState<'ready' | 'start' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await runtime.lobby.getLobby(campaignId);
      setLobby(next);
      setError(null);
      if (next.phase === 'active' && next.activeSessionId) {
        navigate(`/sessions/${next.activeSessionId}`, { replace: true });
      }
    } catch {
      setLobby(null);
    }
  }, [campaignId, navigate, runtime]);

  useEffect(() => {
    let active = true;
    void refresh().then(() => {
      if (!active) return;
    });
    const timer = window.setInterval(() => {
      void refresh();
    }, 700);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function toggleReady() {
    if (!lobby || !lobby.capabilities.canSetReady || busy) return;
    setBusy('ready');
    const commandId = crypto.randomUUID();
    let result = await runtime.lobby.setReady({
      commandId,
      campaignId,
      ready: !lobby.self.ready,
    });
    if (result.kind === 'accepted') {
      const lookedUp = await runtime.lobby.lookupReadyCommand(commandId);
      if (lookedUp.kind === 'unknown') {
        setBusy(null);
        setError('Не удалось изменить готовность.');
        return;
      }
      result = lookedUp;
    }
    setBusy(null);
    if (result.kind === 'rejected') {
      setError('Не удалось изменить готовность.');
      return;
    }
    await refresh();
  }

  async function startSession() {
    if (!lobby || !lobby.capabilities.canStartSession || busy) return;
    if (lobby.startBlockReasons.length > 0) return;
    setBusy('start');
    const commandId = crypto.randomUUID();
    let result = await runtime.lobby.startSession({
      commandId,
      campaignId,
    });
    if (result.kind === 'accepted') {
      const lookedUp = await runtime.lobby.lookupStartCommand(commandId);
      if (lookedUp.kind === 'unknown') {
        setBusy(null);
        setError('Сессию пока нельзя начать.');
        return;
      }
      result = lookedUp;
    }
    setBusy(null);
    if (result.kind === 'rejected') {
      setError('Сессию пока нельзя начать.');
      await refresh();
      return;
    }
    if (result.kind === 'confirmed') {
      navigate(`/sessions/${result.sessionId}`, { replace: true });
    }
  }

  if (lobby === undefined) {
    return <div className="boot-state" role="status">Открываем лобби…</div>;
  }
  if (lobby === null) {
    return (
      <section className="page-card narrow">
        <h1>Лобби недоступно</h1>
        <p>Сначала завершите персонажа или вернитесь в центр кампании.</p>
        <AppLink to={`/campaigns/${campaignId}`} navigate={navigate} className="button">
          К центру кампании
        </AppLink>
      </section>
    );
  }

  const canStart =
    lobby.capabilities.canStartSession &&
    lobby.startBlockReasons.length === 0 &&
    busy !== 'start';

  return (
    <section className="lobby-page">
      <div className="center-heading">
        <div>
          <p className="eyebrow">Лобби · {player.displayName}</p>
          <h1>{lobby.campaignName}</h1>
          <p className="lead">
            Отметьте готовность. Сессию запускает только владелец кампании после готовности всех
            присоединившихся игроков.
          </p>
        </div>
      </div>

      <ul className="lobby-roster" aria-label="Участники лобби">
        {lobby.members.map((member) => (
          <li key={member.playerId} className={`lobby-member presence-${member.presence}`}>
            <span className={`status-dot ${member.presence}`} aria-hidden="true" />
            <div>
              <strong>{member.character?.name ?? 'Без персонажа'}</strong>
                    <small>
                      {member.displayName}
                      {member.isOwner ? ' · владелец кампании' : ''}
                    </small>
                    <small>
                      Персонаж: {member.characterCompleted ? 'завершён' : 'не завершён'}
                      {' · '}
                      Готовность: {member.ready ? 'готова' : 'не отмечена'}
                      {' · '}
                      Связь: {presenceLabel(member.presence)}
                    </small>
            </div>
            <b>{member.ready ? 'Готов' : 'Не готов'}</b>
          </li>
        ))}
        {lobby.openSeats > 0 ? (
          <li className="lobby-member open-seat">
            <span className="status-dot empty" aria-hidden="true" />
            <div>
              <strong>Свободные места: {lobby.openSeats}</strong>
              <small>Пустые места не блокируют старт</small>
            </div>
            <b>Не блокирует</b>
          </li>
        ) : null}
      </ul>

      {lobby.capabilities.canStartSession ? (
        <div
          className={`notice ${lobby.startBlockReasons.length ? 'warning' : 'accent'}`}
          role="status"
        >
          <strong>
            {lobby.startBlockReasons.length
              ? 'Сессию пока нельзя начать'
              : 'Все присоединившиеся игроки готовы'}
          </strong>
          <span>
            {lobby.startBlockReasons.length
              ? lobby.startBlockReasons.map((reason) => reason.message).join(' ')
              : 'Отключённый готовый игрок и свободные места не мешают запуску.'}
          </span>
        </div>
      ) : (
        <div className="notice accent" role="status">
          <strong>Ожидайте запуска владельцем</strong>
          <span>Вы видите подготовку группы, но запуск сессии вам недоступен.</span>
        </div>
      )}

      {error ? <p className="field-error" role="alert">{error}</p> : null}

      <div className="form-actions lobby-actions">
        <button
          type="button"
          className="button"
          disabled={!lobby.capabilities.canSetReady || busy === 'ready'}
          onClick={() => void toggleReady()}
        >
          {lobby.self.ready ? 'Снять готовность' : 'Я готов'}
        </button>
        {lobby.capabilities.canStartSession ? (
          <button
            type="button"
            className="button primary"
            disabled={!canStart}
            onClick={() => void startSession()}
          >
            {busy === 'start' ? 'Запускаем сессию…' : 'Начать сессию'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

const eventKindLabel: Record<GameEvent['type'], string> = {
  narration: 'Повествование',
  action: 'Действие',
  speech: 'Речь',
  state: 'Изменение состояния',
};

function SessionWorkspacePage({
  runtime,
  repositories,
  player,
  sessionId,
  navigate,
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
  player: CurrentPlayer;
  sessionId: string;
  navigate: Navigate;
}) {
  const [workspace, setWorkspace] = useState<SessionWorkspace | null>();
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [streaming, setStreaming] = useState<NarrationProgress | null>(null);
  const [intentText, setIntentText] = useState('');
  const [commandId, setCommandId] = useState<string>(() => crypto.randomUUID());
  const [commandState, setCommandState] = useState<
    'draft' | 'submitting' | 'accepted' | 'rejected' | 'outcome-unknown'
  >('draft');
  const [repositoryReady, setRepositoryReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const [sessionLayout, setSessionLayout] = useState<WorkspaceSessionLayout>(() =>
    new WorkspaceSessionAdapter().getState(),
  );
  const sessionAdapterRef = useRef(new WorkspaceSessionAdapter());
  const launcherButtonRefs = useRef<Partial<Record<PanelId, HTMLButtonElement | null>>>({});
  const inspectorRef = useRef<HTMLElement | null>(null);
  const lastLauncherRef = useRef<HTMLButtonElement | null>(null);
  const didAutoOpenScene = useRef(false);

  async function refreshHistory() {
    const page = await runtime.history.getEvents({ sessionId });
    setEvents(page.events);
    setStreaming(await runtime.session.getNarrationProgress(sessionId));
  }

  useEffect(() => {
    const adapter = sessionAdapterRef.current;
    setSessionLayout(adapter.getState());
    return adapter.subscribe(setSessionLayout);
  }, []);

  useEffect(() => {
    if (!workspace || !repositoryReady || didAutoOpenScene.current) return;
    didAutoOpenScene.current = true;
    sessionAdapterRef.current.openOrFocus('scene');
  }, [repositoryReady, workspace]);

  useEffect(() => {
    let active = true;
    async function refreshWorkspace() {
      try {
        const value = await runtime.session.getWorkspace(sessionId);
        if (active) setWorkspace(value);
      } catch {
        if (active) setWorkspace(null);
      }
    }
    void refreshWorkspace();
    const timer = window.setInterval(() => {
      void refreshWorkspace();
    }, 700);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [runtime, sessionId]);

  useEffect(() => {
    if (!workspace) return;
    let active = true;
    void Promise.all([
      repositories.sessionIntentDrafts.load(player.playerId, sessionId),
      repositories.pendingSessionCommands.load(player.playerId, sessionId),
      runtime.history.getEvents({ sessionId }),
      runtime.session.getNarrationProgress(sessionId),
    ]).then(async ([draft, pending, history, progress]) => {
      if (!active) return;
      setEvents(history.events);
      setStreaming(progress);
      const restoredCommandId = pending?.commandId ?? draft?.commandId ?? crypto.randomUUID();
      setCommandId(restoredCommandId);
      setIntentText(draft?.text ?? '');
      if (!draft) {
        await repositories.sessionIntentDrafts.save(
          createSessionIntentDraftRecord(player.playerId, sessionId, restoredCommandId, ''),
        );
      }
      if (!pending) {
        setRepositoryReady(true);
        return;
      }
      setCommandState(pending.state);
      setRepositoryReady(true);
      const result = await runtime.session.lookupCommand(pending.commandId);
      if (!active) return;
      if (result.kind === 'confirmed') {
        await Promise.all([
          repositories.sessionIntentDrafts.remove(player.playerId, sessionId),
          repositories.pendingSessionCommands.remove(player.playerId, sessionId),
        ]);
        setIntentText('');
        setCommandId(crypto.randomUUID());
        setCommandState('draft');
        await refreshHistory();
      } else if (result.kind === 'rejected') {
        const nextCommandId = crypto.randomUUID();
        await repositories.pendingSessionCommands.remove(player.playerId, sessionId);
        await repositories.sessionIntentDrafts.save(
          createSessionIntentDraftRecord(
            player.playerId,
            sessionId,
            nextCommandId,
            draft?.text ?? '',
          ),
        );
        setCommandId(nextCommandId);
        setCommandState('rejected');
        await refreshHistory();
      } else if (result.kind === 'accepted') {
        setCommandState('accepted');
        await repositories.pendingSessionCommands.save(
          createPendingSessionCommand(player.playerId, sessionId, pending.commandId, 'accepted'),
        );
        await refreshHistory();
      } else {
        setCommandState('outcome-unknown');
      }
    }).catch(() => {
      if (active) setStorageProblem(true);
    }).finally(() => {
      if (active) setRepositoryReady(true);
    });
    return () => { active = false; };
  }, [player.playerId, repositories, runtime, sessionId, workspace?.sessionId]);

  useLayoutEffect(() => {
    if (!workspace || !repositoryReady) return;
    const heading = document.querySelector<HTMLElement>('.session-history h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [repositoryReady, workspace?.sessionId]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, [contenteditable="true"]')) return;
      const adapter = sessionAdapterRef.current;
      if (event.altKey) {
        if (event.key.toLowerCase() === 'r') {
          event.preventDefault();
          adapter.reset();
          return;
        }
        if (event.key.toLowerCase() === 'l') {
          event.preventDefault();
          adapter.setArranging(!adapter.getState().arranging);
          return;
        }
        const panelId = panelShortcutId(event.key);
        if (panelId && isInspectorPanelId(panelId)) {
          event.preventDefault();
          openPanelFromLauncher(panelId, launcherButtonRefs.current[panelId] ?? null);
        }
        return;
      }
      const activeId = adapter.getLayout().activePanelId;
      if (event.key === 'Escape' && activeId && isInspectorPanelId(activeId)) {
        event.preventDefault();
        adapter.setPlacement('docked');
        lastLauncherRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function openPanelFromLauncher(
    panelId: Extract<PanelId, 'scene' | 'character' | 'party'>,
    button: HTMLButtonElement | null,
  ) {
    lastLauncherRef.current = button;
    sessionAdapterRef.current.openOrFocus(panelId);
    queueMicrotask(() => {
      inspectorRef.current
        ?.querySelector<HTMLElement>('.expanded-panel, .compact-panel')
        ?.focus();
    });
  }

  function goToSceneHistoryAnchor() {
    if (!workspace) return;
    const eventId = workspace.scene.historyAnchorEventId;
    const article = document.querySelector<HTMLElement>(
      `[data-event-id="${CSS.escape(eventId)}"]`,
    );
    if (!article) return;
    article.setAttribute('tabindex', '-1');
    article.scrollIntoView?.({ block: 'center' });
    article.focus();
  }

  function goToPartyMember(member: PartyMemberView) {
    const historyScroll = document.querySelector('.session-history');
    const previousTop = historyScroll?.scrollTop ?? 0;
    if (member.playerId === player.playerId) {
      openPanelFromLauncher('character', lastLauncherRef.current);
    } else {
      openPanelFromLauncher('party', lastLauncherRef.current);
    }
    queueMicrotask(() => {
      if (historyScroll) historyScroll.scrollTop = previousTop;
    });
  }

  function updateIntent(text: string) {
    setIntentText(text);
    void repositories.sessionIntentDrafts
      .save(createSessionIntentDraftRecord(player.playerId, sessionId, commandId, text))
      .catch(() => setStorageProblem(true));
    if (commandState === 'rejected') setCommandState('draft');
  }

  async function submitIntent() {
    if (
      storageProblem ||
      commandState === 'submitting' ||
      commandState === 'accepted' ||
      commandState === 'outcome-unknown' ||
      !intentText.trim()
    ) return;

    setCommandState('submitting');
    try {
      await repositories.pendingSessionCommands.save(
        createPendingSessionCommand(player.playerId, sessionId, commandId, 'submitting'),
      );
    } catch {
      setStorageProblem(true);
      setCommandState('rejected');
      return;
    }

    let result = await runtime.session.submitIntent({
      commandId,
      sessionId,
      mode: 'action',
      text: intentText,
    });
    if (result.kind === 'accepted') {
      setCommandState('accepted');
      try {
        await repositories.pendingSessionCommands.save(
          createPendingSessionCommand(player.playerId, sessionId, commandId, 'accepted'),
        );
      } catch {
        setStorageProblem(true);
      }
      await refreshHistory();
      const confirmedResult = await runtime.session.lookupCommand(commandId);
      if (confirmedResult.kind === 'unknown') {
        setCommandState('outcome-unknown');
        return;
      }
      result = confirmedResult;
    }
    if (result.kind === 'confirmed') {
      await Promise.all([
        repositories.sessionIntentDrafts.remove(player.playerId, sessionId),
        repositories.pendingSessionCommands.remove(player.playerId, sessionId),
      ]);
      setIntentText('');
      setCommandId(crypto.randomUUID());
      setCommandState('draft');
      await refreshHistory();
    } else if (result.kind === 'rejected') {
      await repositories.pendingSessionCommands.remove(player.playerId, sessionId);
      const nextCommandId = crypto.randomUUID();
      setCommandState('rejected');
      setCommandId(nextCommandId);
      await repositories.sessionIntentDrafts.save(
        createSessionIntentDraftRecord(player.playerId, sessionId, nextCommandId, intentText),
      );
      await refreshHistory();
    }
  }

  if (workspace === undefined) {
    return <div className="boot-state" role="status">Открываем игровую сессию…</div>;
  }
  if (workspace === null) {
    return (
      <div className="app-shell">
        <section className="page-card narrow">
          <h1>Сессия недоступна</h1>
          <button className="button ghost" type="button" onClick={() => navigate('/')}>
            На главную
          </button>
        </section>
      </div>
    );
  }
  if (!repositoryReady) {
    return <div className="boot-state" role="status">Открываем игровую сессию…</div>;
  }

  const busy = commandState === 'submitting' || commandState === 'accepted' || commandState === 'outcome-unknown';
  const layout = activePanelLayout(sessionLayout);
  const presetId = sessionLayout.presetId;
  const arranging = sessionLayout.arranging;
  const historyWidthPercent = sessionLayout.historyWidthPercent;
  const historyWidthPx = resolveHistoryWidthPx(
    historyWidthPercent,
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const sceneOpen = layout.openPanels.includes('scene');
  const characterOpen = layout.openPanels.includes('character');
  const partyOpen = layout.openPanels.includes('party');
  const inspectorOpen = sceneOpen || characterOpen || partyOpen;
  const activeInspectorId =
    layout.activePanelId && isInspectorPanelId(layout.activePanelId)
      ? layout.activePanelId
      : partyOpen
        ? 'party'
        : sceneOpen
          ? 'scene'
          : characterOpen
            ? 'character'
            : null;

  const inspectors = (
    <>
      {inspectorOpen && activeInspectorId === 'scene' && (
        <SceneInspector
          scene={workspace.scene}
          expanded={layout.expanded}
          placement={layout.placement}
          openPanels={layout.openPanels}
          activePanelId={activeInspectorId}
          panelRef={inspectorRef}
          onSelectPanel={(panelId) =>
            openPanelFromLauncher(
              panelId as 'scene' | 'character' | 'party',
              lastLauncherRef.current,
            )
          }
          onPlacementChange={(placement) => sessionAdapterRef.current.setPlacement(placement)}
          onToggleExpanded={() => sessionAdapterRef.current.toggleExpanded()}
          onGoToHistory={goToSceneHistoryAnchor}
        />
      )}
      {inspectorOpen && activeInspectorId === 'character' && (
        <CharacterInspector
          character={workspace.character}
          expanded={layout.expanded}
          placement={layout.placement}
          openPanels={layout.openPanels}
          activePanelId={activeInspectorId}
          panelRef={inspectorRef}
          onSelectPanel={(panelId) =>
            openPanelFromLauncher(
              panelId as 'scene' | 'character' | 'party',
              lastLauncherRef.current,
            )
          }
          onPlacementChange={(placement) => sessionAdapterRef.current.setPlacement(placement)}
          onToggleExpanded={() => sessionAdapterRef.current.toggleExpanded()}
        />
      )}
      {inspectorOpen && activeInspectorId === 'party' && (
        <PartyInspector
          party={workspace.party}
          expanded={layout.expanded}
          placement={layout.placement}
          openPanels={layout.openPanels}
          activePanelId={activeInspectorId}
          panelRef={inspectorRef}
          onSelectPanel={(panelId) =>
            openPanelFromLauncher(
              panelId as 'scene' | 'character' | 'party',
              lastLauncherRef.current,
            )
          }
          onPlacementChange={(placement) => sessionAdapterRef.current.setPlacement(placement)}
          onToggleExpanded={() => sessionAdapterRef.current.toggleExpanded()}
          onGoToMember={goToPartyMember}
        />
      )}
    </>
  );

  const historyHost = (
    <main className="history-host" data-panel-host="history">
      <section className="session-history" aria-label="Игровая история">
        <div className="history-heading">
          <p className="eyebrow">Пресет · {PRESET_LABELS[presetId].toLowerCase()}</p>
          <h1>{workspace.sceneTitle}</h1>
          <p className="lead">
            Подтверждённые события идут в причинном порядке. Streaming не является фактом.
          </p>
        </div>
        <div className="chronicle" aria-live="polite">
          {events.length === 0 && !streaming && (
            <p className="muted">Пока нет подтверждённых игровых событий. История появится здесь.</p>
          )}
          {events.map((event) => (
            <article
              key={event.eventId}
              data-event-id={event.eventId}
              className={`history-event event-${event.type}`}
            >
              <div className="event-meta">
                <span>{event.actorName ?? eventKindLabel[event.type]}</span>
                <small>{eventKindLabel[event.type]} · поз. {event.position}</small>
              </div>
              <p>{event.text}</p>
            </article>
          ))}
          {streaming && (
            <aside className="streaming-block" aria-label="Неподтверждённый текст рассказчика">
              <strong>Рассказчик продолжает…</strong>
              <p>{streaming.text}</p>
              <small>Черновой текст ещё не является игровым событием и может измениться.</small>
            </aside>
          )}
        </div>
      </section>

      <form
        className="intent-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void submitIntent();
        }}
      >
        <div className="composer-mode" aria-label="Режим намерения">
          <span className="mode-selected">Действие</span>
        </div>
        {storageProblem && (
          <div className="command-state rejected" role="alert">
            <strong>Локальное хранилище недоступно.</strong> Отправка намерения заблокирована.
          </div>
        )}
        {commandState === 'submitting' && (
          <div className="command-state pending" role="status">
            Отправляем намерение…
          </div>
        )}
        {commandState === 'accepted' && (
          <div className="command-state accepted" role="status">
            Команда принята. Ждём подтверждённое игровое событие…
          </div>
        )}
        {commandState === 'rejected' && (
          <div className="command-state rejected" role="alert">
            <strong>Намерение отклонено.</strong> Черновик сохранён — исправьте и повторите вручную.
          </div>
        )}
        {commandState === 'outcome-unknown' && (
          <div className="command-state rejected" role="alert">
            <strong>Исход команды пока неизвестен.</strong> Перезагрузите страницу, чтобы сверить подтверждение.
          </div>
        )}
        <label>
          <span>Что намерена сделать {workspace.characterName}?</span>
          <textarea
            rows={3}
            value={intentText}
            onChange={(event) => updateIntent(event.target.value)}
            disabled={busy || storageProblem}
          />
        </label>
        <div className="composer-actions">
          <button
            className="button primary"
            type="submit"
            disabled={busy || storageProblem || !intentText.trim()}
          >
            {commandState === 'submitting'
              ? 'Отправляем…'
              : commandState === 'accepted'
                ? 'Ожидаем подтверждение…'
                : 'Выразить намерение'}
          </button>
          <small>
            {commandState === 'draft'
              ? 'Черновик сохраняется локально и не меняет историю'
              : 'История обновится только после подтверждённого события'}
          </small>
        </div>
      </form>
    </main>
  );

  return (
    <div className="session-shell">
      <header className="session-header">
        <div className="session-brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <strong>DWEngine</strong>
            <small>{workspace.campaignName}</small>
          </div>
        </div>
        <div className="session-status" role="status">
          <span className="connection"><span aria-hidden="true" />Сессия активна</span>
          <span>Spotlight: {workspace.spotlightName}</span>
        </div>
        <div className="session-account">
          {player.displayName} · {workspace.characterName}
        </div>
      </header>

      <div
        className={`session-workspace preset-${presetId}${inspectorOpen ? ' has-inspector' : ''}${arranging ? ' arranging' : ''}`}
        style={
          presetId === 'history-right'
            ? ({ '--history-width': `${historyWidthPx}px` } as CSSProperties)
            : undefined
        }
        data-preset={presetId}
      >
        {presetId === 'history-center' ? (
          <>
            {historyHost}
            {inspectors}
          </>
        ) : (
          <>
            <aside className="tool-canvas" aria-label="Рабочая область панелей" data-panel-host="tools">
              <header className="tool-canvas-heading">
                <div>
                  <p className="eyebrow">Рабочая область</p>
                  <strong>{workspace.sceneTitle}</strong>
                </div>
                <p className="muted">
                  Вспомогательные панели живут слева. Закреплённая история справа панели не принимает.
                </p>
              </header>
              <div className="tool-canvas-body">
                {inspectors}
                {arranging && (
                  <div className="drop-zones" role="group" aria-label="Допустимые зоны размещения">
                    <button
                      type="button"
                      className="drop-zone"
                      onClick={() => sessionAdapterRef.current.setPlacement('docked')}
                    >
                      Закрепить в рабочей области
                    </button>
                    <button
                      type="button"
                      className="drop-zone"
                      onClick={() => sessionAdapterRef.current.setPlacement('tabbed')}
                    >
                      Объединить во вкладку
                    </button>
                    <button
                      type="button"
                      className="drop-zone"
                      onClick={() => sessionAdapterRef.current.setPlacement('floating')}
                    >
                      Оставить свободно
                    </button>
                  </div>
                )}
                {!inspectorOpen && (
                  <p className="muted">Откройте панель из launcher внизу или Alt+1…3.</p>
                )}
              </div>
            </aside>
            <aside
              className="fixed-history"
              aria-label="Закреплённая история"
              data-accepts-panels="false"
            >
              {historyHost}
            </aside>
          </>
        )}
      </div>

      <footer className="session-footer">
        <nav aria-label="Панели сессии">
          {PANEL_ORDER.map((panelId) => {
            const enabled = isInspectorPanelId(panelId);
            const isActive = layout.activePanelId === panelId && inspectorOpen;
            return (
              <button
                key={panelId}
                type="button"
                ref={(node) => {
                  launcherButtonRefs.current[panelId] = node;
                }}
                className={isActive ? 'active' : undefined}
                aria-current={isActive ? 'true' : undefined}
                disabled={!enabled}
                onClick={(event) => {
                  if (isInspectorPanelId(panelId)) {
                    openPanelFromLauncher(panelId, event.currentTarget);
                  }
                }}
              >
                {PANEL_LABELS[panelId]}
              </button>
            );
          })}
        </nav>
        <div className="layout-controls" aria-label="Раскладка рабочего пространства">
          <div className="preset-switcher" role="group" aria-label="Пресет рабочего пространства">
            {(Object.keys(PRESET_LABELS) as WorkspacePresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={presetId === id ? 'active' : undefined}
                aria-pressed={presetId === id}
                onClick={() => sessionAdapterRef.current.switchPreset(id)}
              >
                {PRESET_LABELS[id]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={arranging ? 'active' : undefined}
            aria-pressed={arranging}
            onClick={() => sessionAdapterRef.current.setArranging(!arranging)}
          >
            Раскладка
          </button>
          <button type="button" onClick={() => sessionAdapterRef.current.reset()}>
            Сбросить
          </button>
          {presetId === 'history-right' && (
            <label className="width-control">
              История {historyWidthPercent}%
              <input
                aria-label="Ширина закреплённой истории"
                type="range"
                min={36}
                max={42}
                value={historyWidthPercent}
                onChange={(event) =>
                  sessionAdapterRef.current.setHistoryWidthPercent(Number(event.target.value))
                }
              />
            </label>
          )}
        </div>
        <span>
          Панели · Alt+1–3 · Alt+L раскладка · Alt+R сброс · Esc возвращает фокус к launcher
        </span>
      </footer>
    </div>
  );
}
