import { useCallback, useEffect, useMemo, useState } from 'react';

// Three variants of the path to a game session, switchable via ?variant=, on the throwaway /prototype/session-entry route.
type Variant = 'A' | 'B' | 'C';
type Journey = 'new' | 'invite' | 'returning';
type InviteCase = 'happy' | 'invalid' | 'full';
type Stage = 'home' | 'invitation' | 'sign-in' | 'invite-confirm' | 'campaign' | 'center' | 'character' | 'lobby' | 'session';

type Draft = {
  identity: string;
  campaign: string;
  character: string;
  characterClass: string;
  ready: boolean;
};

const variantMeta: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Направляемый маршрут', note: 'Один следующий шаг, последствия рядом' },
  B: { name: 'Центр кампаний', note: 'Весь контекст и незавершённые задачи сразу' },
  C: { name: 'Дорожная карта', note: 'Путь как цепочка осознанных решений' },
};

const journeyMeta: Record<Journey, { name: string; description: string }> = {
  new: { name: 'Новый владелец', description: 'Создать кампанию и собственного персонажа' },
  invite: { name: 'По приглашению', description: 'Проверить кампанию и присоединиться после входа' },
  returning: { name: 'Вернувшийся игрок', description: 'Продолжить последнюю активную кампанию' },
};

const stageMeta: Record<Stage, { short: string; title: string }> = {
  home: { short: 'Главная', title: 'Куда вы хотите отправиться?' },
  invitation: { short: 'Приглашение', title: 'Тени над Вольным портом' },
  'sign-in': { short: 'Mock-вход', title: 'Кем вы будете сегодня?' },
  'invite-confirm': { short: 'Подтверждение', title: 'Присоединиться к кампании?' },
  campaign: { short: 'Кампания', title: 'Создайте основу кампании' },
  center: { short: 'Центр', title: 'С возвращением в кампанию' },
  character: { short: 'Персонаж', title: 'Кем вы войдёте в историю?' },
  lobby: { short: 'Лобби', title: 'Все ли готовы начать?' },
  session: { short: 'Сессия', title: 'Печать под мостовой' },
};

function stagesFor(journey: Journey): Stage[] {
  if (journey === 'invite') return ['invitation', 'sign-in', 'invite-confirm', 'character', 'lobby', 'session'];
  if (journey === 'returning') return ['home', 'sign-in', 'center', 'lobby', 'session'];
  return ['home', 'sign-in', 'campaign', 'character', 'lobby', 'session'];
}

function readRoute() {
  const search = new URLSearchParams(window.location.search);
  const rawVariant = search.get('variant');
  const rawJourney = search.get('journey');
  const rawCase = search.get('case');
  const journey = (rawJourney === 'invite' || rawJourney === 'returning' ? rawJourney : 'new') as Journey;
  const allowed = stagesFor(journey);
  const rawStage = search.get('stage') as Stage | null;
  return {
    variant: (rawVariant === 'B' || rawVariant === 'C' ? rawVariant : 'A') as Variant,
    journey,
    inviteCase: (rawCase === 'invalid' || rawCase === 'full' ? rawCase : 'happy') as InviteCase,
    stage: rawStage && allowed.includes(rawStage) ? rawStage : allowed[0],
  };
}

function replaceSearch(values: Record<string, string>) {
  const url = new URL(window.location.href);
  Object.entries(values).forEach(([key, value]) => url.searchParams.set(key, value));
  window.history.replaceState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function pushStage(stage: Stage) {
  const url = new URL(window.location.href);
  url.searchParams.set('stage', stage);
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return route;
}

function PixelMark({ kind = 'door' }: { kind?: 'door' | 'map' | 'camp' }) {
  return <span className={`pixel-mark pixel-${kind}`} aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>;
}

function Brand() {
  return <a className="brand" href="/?variant=A&journey=new&stage=home"><PixelMark /><span><strong>DWEngine</strong><small>совместная хроника</small></span></a>;
}

function ProductHeader({ draft, stage }: { draft: Draft; stage: Stage }) {
  return <header className="product-header">
    <Brand />
    <div className="header-context"><span>{draft.campaign || 'Путь к новой кампании'}</span><small>{stageMeta[stage].short}</small></div>
    <button className="quiet-button">Помощь</button>
    <button className="identity-chip"><span>{draft.identity.slice(0, 1)}</span>{draft.identity}</button>
  </header>;
}

function JourneyPicker({ current }: { current: Journey }) {
  return <div className="journey-picker" aria-label="Проверяемый путь">
    {(Object.keys(journeyMeta) as Journey[]).map((key) => <button key={key} className={current === key ? 'selected' : ''} onClick={() => replaceSearch({ journey: key, stage: stagesFor(key)[0] })}>
      <strong>{journeyMeta[key].name}</strong><small>{journeyMeta[key].description}</small>
    </button>)}
  </div>;
}

function InviteStatus({ inviteCase }: { inviteCase: InviteCase }) {
  if (inviteCase === 'invalid') return <div className="notice danger"><strong>Код не найден</strong><span>Проверьте шесть символов или попросите новую ссылку. Введённое значение осталось в поле.</span></div>;
  if (inviteCase === 'full') return <div className="notice warning"><strong>В кампании нет свободных мест</strong><span>Владелец может увеличить лимит или прислать приглашение позже. Вход не создаст участие.</span></div>;
  return <div className="invite-summary"><div><span>Владелец кампании</span><strong>Марта Лис</strong></div><div><span>Правила</span><strong>Dungeon World · 2.0</strong></div><div><span>Свободно</span><strong>2 из 5 мест</strong></div></div>;
}

type TaskProps = {
  stage: Stage;
  journey: Journey;
  inviteCase: InviteCase;
  draft: Draft;
  updateDraft: (patch: Partial<Draft>) => void;
  next: () => void;
};

function StageTask({ stage, journey, inviteCase, draft, updateDraft, next }: TaskProps) {
  const blockedInvite = journey === 'invite' && inviteCase !== 'happy' && (stage === 'invitation' || stage === 'invite-confirm');
  if (stage === 'home') return <div className="task-body home-task">
    <PixelMark kind="camp" /><p className="lead">Создайте новую историю или спокойно вернитесь туда, где остановились.</p>
    <JourneyPicker current={journey} />
    <button className="primary" onClick={next}>{journey === 'returning' ? 'Продолжить «Тени над Вольным портом»' : 'Начать новый путь'}</button>
    <button className="text-button" onClick={() => replaceSearch({ journey: 'invite', stage: 'invitation' })}>У меня есть код приглашения</button>
  </div>;

  if (stage === 'invitation' || stage === 'invite-confirm') return <div className="task-body">
    <span className="eyebrow">Приглашение · Q7K-4M2</span><h2>Тени над Вольным портом</h2><p className="lead">Приключение о долгах, старых печатях и людях, которым всё ещё можно доверять.</p>
    <InviteStatus inviteCase={inviteCase} />
    {stage === 'invite-confirm' && inviteCase === 'happy' && <div className="notice accent"><strong>Вы вошли как {draft.identity}</strong><span>Приглашение проверено повторно. Присоединение создаст ваше участие, но ещё не персонажа.</span></div>}
    <button className="primary" disabled={blockedInvite} onClick={next}>{stage === 'invitation' ? 'Продолжить со входом' : 'Подтвердить присоединение'}</button>
    <small className="consequence">Кампания не изменится, пока вы явно не подтвердите присоединение после входа.</small>
  </div>;

  if (stage === 'sign-in') return <div className="task-body">
    <span className="eyebrow">Mock-авторизация</span><h2>Выберите личность</h2><p>Это локальный проверяемый вход. Пароль и реальные данные не нужны.</p>
    <div className="identity-list">
      {['Ильяс Шингаров', 'Анна Рэй', 'Марта Лис'].map((name, index) => <button key={name} className={draft.identity === name ? 'selected' : ''} onClick={() => updateDraft({ identity: name })}><span>{name.slice(0, 1)}</span><strong>{name}</strong><small>{index === 2 ? 'Владелец другой кампании' : 'Игрок'}</small></button>)}
    </div>
    <button className="primary" onClick={next}>Войти как {draft.identity}</button>
    <small className="consequence">{journey === 'invite' ? 'После входа вернём вас к приглашению и проверим его ещё раз.' : journey === 'returning' ? 'После входа откроем последнюю активную кампанию.' : 'После входа вернём вас к созданию кампании.'}</small>
  </div>;

  if (stage === 'campaign') return <form className="task-body form-grid" onSubmit={(event) => { event.preventDefault(); next(); }}>
    <span className="eyebrow">Шаг 1 из 3 · Основы</span><h2>Название и рамки</h2>
    <label className="wide"><span>Название кампании</span><input value={draft.campaign} onChange={(event) => updateDraft({ campaign: event.target.value })} /></label>
    <label><span>Максимум игроков</span><select defaultValue="5"><option>3</option><option>4</option><option>5</option><option>6</option></select></label>
    <label><span>Версия правил</span><select defaultValue="Dungeon World · 2.0"><option>Dungeon World · 2.0</option><option>Dungeon World · Classic</option></select></label>
    <div className="campaign-steps"><span className="done">1 · Основы</span><span>2 · Тон и границы</span><span>3 · Начальная ситуация</span></div>
    <div className="notice accent wide"><strong>Что будет дальше</strong><span>На последнем шаге вы проверите все параметры. Кампания создастся одной подтверждённой командой.</span></div>
    <button className="primary wide" type="submit">Сохранить черновик и продолжить</button>
  </form>;

  if (stage === 'center') return <div className="task-body">
    <span className="eyebrow">Последняя активная кампания</span><h2>{draft.campaign}</h2><p className="lead">Сессия ещё не началась. Ваш персонаж готов, остальные участники собираются в лобби.</p>
    <div className="center-stats"><span><strong>4 / 5</strong> участников</span><span><strong>3</strong> готовы</span><span><strong>1</strong> задача для вас</span></div>
    <div className="notice accent"><strong>Следующий шаг: подтвердить готовность</strong><span>Эйра завершена. Откройте лобби, проверьте участников и отметьте готовность.</span></div>
    <button className="primary" onClick={next}>Перейти в лобби</button>
  </div>;

  if (stage === 'character') return <form className="task-body form-grid" onSubmit={(event) => { event.preventDefault(); next(); }}>
    <span className="eyebrow">Черновик сохраняется · 3 поля заполнены</span><h2>Основа персонажа</h2>
    <label className="wide"><span>Имя персонажа</span><input value={draft.character} onChange={(event) => updateDraft({ character: event.target.value })} /></label>
    <label><span>Класс</span><select value={draft.characterClass} onChange={(event) => updateDraft({ characterClass: event.target.value })}><option>Волшебница</option><option>Воин</option><option>Следопыт</option><option>Бард</option></select></label>
    <label><span>Облик</span><select defaultValue="Внимательный взгляд"><option>Внимательный взгляд</option><option>Растрёпанные волосы</option><option>Дорожный плащ</option></select></label>
    <fieldset className="wide"><legend>Что привело вас в порт?</legend><label><input type="radio" name="bond" defaultChecked /> Долг перед старым другом</label><label><input type="radio" name="bond" /> Поиск пропавшей карты</label></fieldset>
    <div className="notice accent wide"><strong>Можно прерваться</strong><span>Черновик привязан к вам и этой кампании. На главной появится действие «Продолжить персонажа».</span></div>
    <button className="primary wide" type="submit">Завершить персонажа</button>
  </form>;

  if (stage === 'lobby') return <div className="task-body lobby-task">
    <div className="lobby-summary"><div><span className="status-dot online" /><span><strong>Эйра</strong><small>{draft.identity} · {draft.ready ? 'готова' : 'не готова'}</small></span><button onClick={() => updateDraft({ ready: !draft.ready })}>{draft.ready ? 'Снять готовность' : 'Я готов'}</button></div><div><span className="status-dot online" /><span><strong>Мира</strong><small>Анна · готова</small></span><b>Готова</b></div><div><span className="status-dot reconnect" /><span><strong>Торвен</strong><small>Сергей · переподключается</small></span><b>Готов</b></div><div><span className="status-dot empty" /><span><strong>Свободное место</strong><small>Приглашение Q7K-4M2 активно</small></span><b>Не блокирует</b></div></div>
    <div className="notice warning"><strong>{draft.ready ? 'Все присоединившиеся игроки готовы' : 'Сначала отметьте готовность'}</strong><span>{draft.ready ? 'Свободное место и отключившийся готовый игрок не блокируют старт.' : 'Готовность сохраняется отдельно от присутствия.'}</span></div>
    <button className="primary" disabled={!draft.ready} onClick={next}>{journey === 'new' ? 'Запустить mock-сессию' : 'Показать начало сессии'}</button>
    <small className="consequence">В production запуск доступен только владельцу после готовности всех присоединившихся игроков.</small>
  </div>;

  return <div className="task-body session-task"><span className="eyebrow">Сессия активна · Spotlight: Мира</span><PixelMark kind="map" /><h2>Вы дошли до игровой сессии</h2><p className="lead">Подтверждённый переход открывает рабочее пространство. Локальный черновик и выбранная раскладка восстановятся отдельно.</p><div className="session-preview"><span>Персонаж <strong>{draft.character}</strong></span><span>Кампания <strong>{draft.campaign}</strong></span><span>Сцена <strong>Старый акведук</strong></span></div><button className="primary">Открыть рабочее пространство</button></div>;
}

function StageProgress({ stages, current, compact = false }: { stages: Stage[]; current: Stage; compact?: boolean }) {
  const currentIndex = stages.indexOf(current);
  return <ol className={`stage-progress ${compact ? 'compact' : ''}`}>{stages.map((stage, index) => <li key={stage} className={index < currentIndex ? 'done' : index === currentIndex ? 'current' : ''}><button onClick={() => index <= currentIndex && pushStage(stage)} disabled={index > currentIndex}><span>{index < currentIndex ? '✓' : index + 1}</span><strong>{stageMeta[stage].short}</strong></button></li>)}</ol>;
}

function VariantA(props: TaskProps & { stages: Stage[] }) {
  const { stage, stages, draft } = props;
  return <div className="variant variant-a"><ProductHeader draft={draft} stage={stage} /><main className="guided-shell"><aside><span className="eyebrow">Ваш маршрут</span><StageProgress stages={stages} current={stage} /><div className="local-save"><span>◆</span><p><strong>Черновики сохранены</strong><small>Только для {draft.identity}</small></p></div></aside><section className="guided-task"><header><span>{stageMeta[stage].short}</span><h1>{stageMeta[stage].title}</h1></header><StageTask {...props} /></section><aside className="consequence-panel"><span className="eyebrow">После этого шага</span><h2>{stage === 'sign-in' ? 'Вернём намерение' : stage === 'character' ? 'Откроется лобби' : stage === 'lobby' ? 'Начнётся сессия' : 'Ничего без подтверждения'}</h2><p>Маршрут изменится только после подтверждённого результата. Назад можно вернуться без потери локального черновика.</p><dl><div><dt>Кампания</dt><dd>{draft.campaign || 'ещё не создана'}</dd></div><div><dt>Персонаж</dt><dd>{draft.character || 'черновик не начат'}</dd></div><div><dt>Готовность</dt><dd>{draft.ready ? 'подтверждена' : 'не отмечена'}</dd></div></dl></aside></main></div>;
}

function VariantB(props: TaskProps & { stages: Stage[] }) {
  const { stage, stages, draft, journey } = props;
  const currentIndex = stages.indexOf(stage);
  return <div className="variant variant-b"><ProductHeader draft={draft} stage={stage} /><main className="hub-shell"><header className="hub-hero"><div><span className="eyebrow">Главная · {draft.identity}</span><h1>{journey === 'returning' ? 'С возвращением' : 'Соберите свою следующую историю'}</h1><p>Все кампании, приглашения и незавершённые задачи остаются на одном навигационном узле.</p></div><PixelMark kind="camp" /></header><section className="hub-grid"><article className="continue-card"><span className="eyebrow">Продолжить сейчас</span><h2>{stageMeta[stage].title}</h2><p>{journeyMeta[journey].description}</p><div className="mini-progress"><i style={{ width: `${((currentIndex + 1) / stages.length) * 100}%` }} /></div><span>{currentIndex + 1} из {stages.length} этапов</span><button className="primary" onClick={() => document.querySelector('.hub-task')?.scrollIntoView()}>Открыть задачу</button></article><article className="campaign-card"><span className="campaign-art"><PixelMark kind="map" /></span><div><span className="eyebrow">Последняя активная</span><h3>{draft.campaign}</h3><p>Эйра · {draft.ready ? 'готова к сессии' : 'подготовка'}</p></div></article><article className="small-card"><span className="badge">1</span><h3>Незавершённые задачи</h3><p>{stage === 'character' ? 'Продолжить черновик Эйры' : 'Текущий этап ждёт вашего решения'}</p></article><article className="small-card"><span className="invite-code">Q7K-4M2</span><h3>Есть приглашение?</h3><button className="text-button" onClick={() => replaceSearch({ journey: 'invite', stage: 'invitation' })}>Проверить код</button></article></section><section className="hub-task"><header><div><span className="eyebrow">Активная задача · {stageMeta[stage].short}</span><h2>{stageMeta[stage].title}</h2></div><StageProgress compact stages={stages} current={stage} /></header><StageTask {...props} /></section></main></div>;
}

function VariantC(props: TaskProps & { stages: Stage[] }) {
  const { stage, stages, draft, journey } = props;
  const currentIndex = stages.indexOf(stage);
  return <div className="variant variant-c"><ProductHeader draft={draft} stage={stage} /><main className="road-shell"><aside className="road-intro"><PixelMark kind="map" /><span className="eyebrow">Путь игрока</span><h1>{journeyMeta[journey].name}</h1><p>{journeyMeta[journey].description}. Каждый переход заранее показывает, что изменится и что останется черновиком.</p><JourneyPicker current={journey} /><blockquote>«Ни один выбор не запускает кампанию неожиданно»</blockquote></aside><section className="road-map"><header><span>Начало</span><i /><span>Игровая сессия</span></header><ol>{stages.map((item, index) => <li key={item} className={index < currentIndex ? 'done' : index === currentIndex ? 'current' : ''}><button onClick={() => index <= currentIndex && pushStage(item)} disabled={index > currentIndex}><span>{index < currentIndex ? '✓' : `0${index + 1}`}</span><div><strong>{stageMeta[item].short}</strong><small>{index < currentIndex ? 'Подтверждено' : index === currentIndex ? 'Ваше решение' : 'После предыдущего шага'}</small></div></button></li>)}</ol><div className="road-state"><span>Сейчас</span><strong>{stageMeta[stage].title}</strong><small>{draft.identity} · {draft.campaign}</small></div></section><section className="decision-desk"><header><span className="eyebrow">Решение {currentIndex + 1} из {stages.length}</span><h2>{stageMeta[stage].title}</h2></header><StageTask {...props} /></section></main></div>;
}

function StateReadout({ variant, journey, inviteCase, stage, draft }: { variant: Variant; journey: Journey; inviteCase: InviteCase; stage: Stage; draft: Draft }) {
  return <output className="state-readout"><strong>STATE</strong><span>variant={variant}</span><span>journey={journey}</span><span>case={inviteCase}</span><span>stage={stage}</span><span>identity={draft.identity}</span><span>campaign={draft.campaign}</span><span>character={draft.character}/{draft.characterClass}</span><span>ready={String(draft.ready)}</span></output>;
}

function PrototypeSwitcher({ variant, journey, inviteCase }: { variant: Variant; journey: Journey; inviteCase: InviteCase }) {
  const variants: Variant[] = ['A', 'B', 'C'];
  const cycle = useCallback((step: number) => replaceSearch({ variant: variants[(variants.indexOf(variant) + step + variants.length) % variants.length] }), [variant]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') cycle(-1);
      if (event.key === 'ArrowRight') cycle(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cycle]);
  return <aside className="prototype-switcher" aria-label="Переключатель throwaway-прототипа"><span className="prototype-tag">THROWAWAY #11</span><button aria-label="Предыдущий вариант" onClick={() => cycle(-1)}>←</button><div className="variant-label"><strong>{variant} — {variantMeta[variant].name}</strong><small>{variantMeta[variant].note}</small></div><button aria-label="Следующий вариант" onClick={() => cycle(1)}>→</button><i /><div className="switch-group" aria-label="Путь">{(['new', 'invite', 'returning'] as Journey[]).map((key) => <button key={key} className={journey === key ? 'selected' : ''} onClick={() => replaceSearch({ journey: key, stage: stagesFor(key)[0] })}>{key === 'new' ? 'Новый' : key === 'invite' ? 'Инвайт' : 'Возврат'}</button>)}</div>{journey === 'invite' && <div className="switch-group" aria-label="Состояние приглашения">{(['happy', 'invalid', 'full'] as InviteCase[]).map((key) => <button key={key} className={inviteCase === key ? 'selected' : ''} onClick={() => replaceSearch({ case: key })}>{key === 'happy' ? 'OK' : key === 'invalid' ? 'Ошибка' : 'Мест нет'}</button>)}</div>}</aside>;
}

export function App() {
  const { variant, journey, inviteCase, stage } = useRoute();
  const [draft, setDraft] = useState<Draft>({ identity: 'Ильяс Шингаров', campaign: 'Тени над Вольным портом', character: 'Эйра', characterClass: 'Волшебница', ready: false });
  const stages = useMemo(() => stagesFor(journey), [journey]);
  const next = () => { const index = stages.indexOf(stage); if (index < stages.length - 1) pushStage(stages[index + 1]); };
  const props = { stage, stages, journey, inviteCase, draft, updateDraft: (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch })), next };
  return <>{variant === 'B' ? <VariantB {...props} /> : variant === 'C' ? <VariantC {...props} /> : <VariantA {...props} />}<StateReadout variant={variant} journey={journey} inviteCase={inviteCase} stage={stage} draft={draft} />{!import.meta.env.PROD && <PrototypeSwitcher variant={variant} journey={journey} inviteCase={inviteCase} />}</>;
}
