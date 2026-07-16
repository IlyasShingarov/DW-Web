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
} from './runtime/contracts';
import {
  createCampaignDraftRecord,
  createPendingCampaignCommand,
  type FrontendRepositories,
} from './repositories/localRepositories';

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
}: {
  runtime: FrontendRuntime;
  repositories: FrontendRepositories;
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
    if (player === null && location.pathname === '/campaigns/new') {
      const returnTo = `${location.pathname}${location.search || '?step=basics'}`;
      navigate(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`, { replace: true });
    }
  }, [location.pathname, location.search, navigate, player]);

  useEffect(() => {
    if (
      !player ||
      location.pathname === '/campaigns/new' ||
      !/^\/campaigns\/[^/]+$/.test(location.pathname)
    ) return;
    let active = true;
    void runtime.navigation.getCanonicalRoute().then((canonicalRoute) => {
      if (active && canonicalRoute !== location.pathname) {
        navigate(canonicalRoute, { replace: true });
      }
    });
    return () => { active = false; };
  }, [location.pathname, navigate, player, runtime]);

  useLayoutEffect(() => {
    const heading = document.querySelector<HTMLElement>('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [location.pathname, location.search, player]);

  if (player === undefined) {
    return <div className="boot-state" role="status">Открываем хронику…</div>;
  }

  let content: ReactNode;
  if (location.pathname === '/') {
    content = <Home player={player} navigate={navigate} />;
  } else if (location.pathname === '/sign-in') {
    content = (
      <SignIn
        runtime={runtime}
        search={location.search}
        navigate={navigate}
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

function Home({ player, navigate }: { player: CurrentPlayer | null; navigate: Navigate }) {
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
              to="/campaigns/new?step=basics"
              navigate={navigate}
              className="button primary"
            >
              Создать кампанию
            </AppLink>
            <span className="secondary-note">
              {player ? `Вы вошли как ${player.displayName}` : 'Вход потребуется перед созданием'}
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

function safeReturnTo(search: string): string {
  const returnTo = new URLSearchParams(search).get('returnTo');
  return returnTo && /^\/campaigns\/new(?:\?step=(basics|atmosphere|situation))?$/.test(returnTo)
    ? returnTo
    : '/';
}

function SignIn({
  runtime,
  search,
  navigate,
  onSignedIn,
}: {
  runtime: FrontendRuntime;
  search: string;
  navigate: Navigate;
  onSignedIn: (player: CurrentPlayer) => void;
}) {
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    const player = await runtime.access.signInMock({ identityId: 'new-owner' });
    onSignedIn(player);
    const canonicalRoute = await runtime.navigation.getCanonicalRoute();
    const returnTo = safeReturnTo(search);
    navigate(returnTo === '/' ? canonicalRoute : returnTo, { replace: true });
  }

  return (
    <section className="page-card narrow sign-in-card">
      <p className="eyebrow">Демо-доступ</p>
      <h1>Mock-вход</h1>
      <p>Выберите тестовую личность. Реальная авторизация появится за тем же портом доступа.</p>
      <button className="identity-card" type="button" aria-label="Войти как Алексей" onClick={() => void signIn()} disabled={pending}>
        <span className="avatar" aria-hidden="true">А</span>
        <span><strong>Алексей</strong><small>Новый игрок</small></span>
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
