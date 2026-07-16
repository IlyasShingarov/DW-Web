import {
  type FormEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useState,
} from 'react';
import {
  createCampaignDraft,
  type CampaignDraft,
  type CampaignDraftIssues,
  validateCampaignDraft,
} from './model/campaignDraft';
import type {
  CampaignCenter,
  CurrentPlayer,
  FrontendRuntime,
  GameEvent,
  NarrationProgress,
  SessionWorkspace,
} from './runtime/contracts';
import {
  createCampaignDraftRecord,
  createPendingCampaignCommand,
  createPendingSessionCommand,
  createSessionIntentDraftRecord,
  type FrontendRepositories,
} from './repositories/localRepositories';

export type AppEntry =
  | { kind: 'create-campaign'; identityId: 'new-owner' }
  | { kind: 'seeded-session'; identityId: 'session-player'; sessionId: string };

type BrowserLocation = { pathname: string; search: string };
type Navigate = (to: string, options?: { replace?: boolean }) => void;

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
  entry = { kind: 'create-campaign', identityId: 'new-owner' },
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
  entry?: AppEntry;
}) {
  const [location, navigate] = useBrowserNavigation();
  const [player, setPlayer] = useState<CurrentPlayer | null | undefined>();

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
    if (/^\/sessions\/[^/]+$/.test(location.pathname)) {
      navigate(
        `/sign-in?returnTo=${encodeURIComponent(location.pathname)}`,
        { replace: true },
      );
    }
  }, [location.pathname, location.search, navigate, player]);

  useEffect(() => {
    if (
      !player ||
      location.pathname === '/campaigns/new' ||
      location.pathname === '/sign-in'
    ) return;
    let active = true;
    void runtime.navigation.getCanonicalRoute().then((canonicalRoute) => {
      if (!active) return;
      if (
        /^\/campaigns\/[^/]+$/.test(location.pathname) &&
        canonicalRoute !== location.pathname
      ) {
        navigate(canonicalRoute, { replace: true });
      }
      if (location.pathname === '/' && entry.kind === 'seeded-session' && canonicalRoute.startsWith('/sessions/')) {
        navigate(canonicalRoute, { replace: true });
      }
    });
    return () => { active = false; };
  }, [entry.kind, location.pathname, navigate, player, runtime]);

  useLayoutEffect(() => {
    if (/^\/sessions\//.test(location.pathname)) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [location.pathname, location.search, player]);

  if (player === undefined) {
    return <div className="boot-state" role="status">Открываем хронику…</div>;
  }

  const sessionMatch = location.pathname.match(/^\/sessions\/([^/]+)$/);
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
        entry={entry}
        onSignedIn={setPlayer}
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
  } else if (/^\/campaigns\/[^/]+$/.test(location.pathname) && player) {
    content = (
      <CampaignCenterPage
        runtime={runtime}
        campaignId={location.pathname.slice('/campaigns/'.length)}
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
  const primaryTo = entry.kind === 'seeded-session'
    ? `/sessions/${entry.sessionId}`
    : '/campaigns/new?step=basics';
  const primaryLabel = entry.kind === 'seeded-session'
    ? 'Открыть игровую сессию'
    : 'Создать кампанию';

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
              {player ? `Вы вошли как ${player.displayName}` : 'Вход потребуется перед продолжением'}
            </span>
          </div>
        </div>
        <div className="chronicle-art" aria-hidden="true">
          <span className="moon" /><span className="tower" /><span className="path" />
        </div>
      </section>
      <section className="feature-strip" aria-label="Возможности">
        <article><strong>Подтверждённая хроника</strong><span>Факты мира отдельно от черновиков</span></article>
        <article><strong>Одна кампания — одна команда</strong><span>Владелец остаётся полноценным игроком</span></article>
        <article><strong>Восстановимый путь</strong><span>Продолжайте с канонического этапа</span></article>
      </section>
    </>
  );
}

function safeReturnTo(search: string, entry: AppEntry): string {
  const returnTo = new URLSearchParams(search).get('returnTo');
  if (returnTo && /^\/campaigns\/new(?:\?step=(basics|atmosphere|situation))?$/.test(returnTo)) {
    return returnTo;
  }
  if (returnTo && /^\/sessions\/[^/]+$/.test(returnTo)) {
    return returnTo;
  }
  return entry.kind === 'seeded-session' ? `/sessions/${entry.sessionId}` : '/';
}

function SignIn({
  runtime,
  search,
  navigate,
  entry,
  onSignedIn,
}: {
  runtime: FrontendRuntime;
  search: string;
  navigate: Navigate;
  entry: AppEntry;
  onSignedIn: (player: CurrentPlayer) => void;
}) {
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    const player = await runtime.access.signInMock({ identityId: entry.identityId });
    onSignedIn(player);
    const canonicalRoute = await runtime.navigation.getCanonicalRoute();
    const returnTo = safeReturnTo(search, entry);
    navigate(returnTo === '/' ? canonicalRoute : returnTo, { replace: true });
  }

  return (
    <section className="page-card narrow sign-in-card">
      <p className="eyebrow">Демо-доступ</p>
      <h1>Mock-вход</h1>
      <p>Выберите тестовую личность. Реальная авторизация появится за тем же портом доступа.</p>
      <button className="identity-card" type="button" aria-label="Войти как Алексей" onClick={() => void signIn()} disabled={pending}>
        <span className="avatar" aria-hidden="true">А</span>
        <span><strong>Алексей</strong><small>{entry.kind === 'seeded-session' ? 'Игрок сессии' : 'Новый игрок'}</small></span>
        <span className="identity-action">{pending ? 'Входим…' : 'Войти как Алексей'}</span>
      </button>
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
  const control = issue
    ? cloneElement(children, { 'aria-describedby': issueId } as Record<string, string>)
    : children;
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

function CampaignCenterPage({ runtime, campaignId }: { runtime: FrontendRuntime; campaignId: string }) {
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
        <li><span>Владелец</span><strong>Вы · владелец и участник</strong></li>
      </ul>
      <div className="campaign-banner" aria-hidden="true">
        <span className="banner-embers" />
        <span className="banner-ridge" />
        <span className="banner-tower" />
      </div>
      <div className="center-grid">
        <article className="center-primary">
          <p className="card-kicker">Следующий шаг</p>
          <h2>Соберите героев</h2>
          <p>
            Создайте своего персонажа или пригласите игроков. Владелец кампании
            остаётся участником группы.
          </p>
          <ol className="prep-checklist">
            <li className="done">Кампания подтверждена runtime</li>
            <li>Создать персонажа</li>
            <li>Пригласить игроков</li>
          </ol>
          <p className="next-slice-note">
            Создание персонажа и приглашения появятся в следующих production-срезах.
          </p>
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

  async function refreshHistory() {
    const page = await runtime.history.getEvents({ sessionId });
    setEvents(page.events);
    setStreaming(await runtime.session.getNarrationProgress(sessionId));
  }

  useEffect(() => {
    let active = true;
    void runtime.session.getWorkspace(sessionId).then(
      (value) => active && setWorkspace(value),
      () => active && setWorkspace(null),
    );
    return () => { active = false; };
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
  }, [player.playerId, repositories, runtime, sessionId, workspace]);

  useLayoutEffect(() => {
    if (!workspace || !repositoryReady) return;
    const heading = document.querySelector<HTMLElement>('.session-history h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [repositoryReady, workspace]);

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

  if (workspace === undefined || !repositoryReady) {
    return <div className="boot-state" role="status">Открываем игровую сессию…</div>;
  }
  if (workspace === null) {
    return (
      <div className="app-shell">
        <section className="page-card narrow">
          <h1>Сессия не найдена</h1>
          <button className="button ghost" type="button" onClick={() => navigate('/')}>
            На главную
          </button>
        </section>
      </div>
    );
  }

  const busy = commandState === 'submitting' || commandState === 'accepted' || commandState === 'outcome-unknown';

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

      <div className="session-workspace preset-history-center">
        <main className="history-host">
          <section className="session-history" aria-label="Игровая история">
            <div className="history-heading">
              <p className="eyebrow">Пресет · центральная история</p>
              <h1>{workspace.sceneTitle}</h1>
              <p className="lead">Подтверждённые события идут в причинном порядке. Streaming не является фактом.</p>
            </div>
            <div className="chronicle" aria-live="polite">
              {events.map((event) => (
                <article key={event.eventId} className={`history-event event-${event.type}`}>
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
      </div>

      <footer className="session-footer">
        <nav aria-label="Панели сессии">
          <button type="button" disabled>Персонаж</button>
          <button type="button" disabled>Группа</button>
          <button type="button" className="active" aria-current="true">Сцена</button>
          <button type="button" disabled>Инвентарь</button>
          <button type="button" disabled>Ходы</button>
          <button type="button" disabled>Карта</button>
          <button type="button" disabled>Журнал</button>
        </nav>
        <span>Минимальный пресет · панели появятся позже</span>
      </footer>
    </div>
  );
}
