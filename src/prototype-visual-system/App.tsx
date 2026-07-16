import { useCallback, useEffect } from 'react';
import { Button } from 'react-aria-components';

type Variant = 'A' | 'B' | 'C';
type Screen = 'session' | 'lobby' | 'campaign';

const variantMeta: Record<Variant, { name: string; density: string; idea: string }> = {
  A: { name: 'Пиксельная хроника', density: 'комфортная', idea: 'Референсная система из исходной спецификации' },
  B: { name: 'Плотный workspace', density: 'плотная', idea: 'Та же система при высокой инструментальной плотности' },
  C: { name: 'Длинная хроника', density: 'просторная', idea: 'Та же система с приоритетом длинного повествования' },
};

const screens: Array<{ id: Screen; label: string }> = [
  { id: 'session', label: 'Игровая сессия' },
  { id: 'lobby', label: 'Лобби' },
  { id: 'campaign', label: 'Центр кампании' },
];

function updateParam(key: string, value: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(key, value);
  window.location.href = url.toString();
}

function Story() {
  return (
    <section className="story" aria-label="Игровая история">
      <div className="day-rule"><span>Сессия 12</span><time>21:14</time></div>
      <article className="entry narration">
        <div className="portrait" aria-hidden="true">✦</div>
        <div><p className="entry-kind">Рассказчик</p><p>Каменная дверь поддаётся не сразу. Из щели тянет холодом, и пламя фонаря на миг становится синим. По ту сторону кто-то медленно проводит когтями по металлу.</p></div>
      </article>
      <article className="entry speech">
        <div className="portrait" aria-hidden="true">Э</div>
        <div><p className="entry-kind">Эйра · речь</p><p>«Не открывайте. Сначала я проверю печать над косяком».</p></div>
      </article>
      <article className="entry move">
        <div className="portrait" aria-hidden="true">20</div>
        <div><p className="entry-kind">Изучить обстановку · 10+</p><p>Что здесь не то, чем кажется? Камень вокруг печати новее кладки, а руны вырезаны поверх старого предупреждения.</p></div>
      </article>
      <article className="entry ooc">
        <div className="portrait" aria-hidden="true">ОИ</div>
        <div><p className="entry-kind">Мира · вне игры</p><p>Я на минуту отойду, не передавайте мне Spotlight.</p></div>
      </article>
      <div className="streaming" role="status"><i /><i /><i /><span>Рассказчик формулирует продолжение</span></div>
    </section>
  );
}

function ComponentLab() {
  return (
    <aside className="component-lab" aria-label="Состояния компонентов">
      <header><span className="kicker">Component states</span><h2>Намерение</h2></header>
      <label className="field">Действие персонажа<textarea defaultValue="Я осторожно провожу пальцами вдоль руны и ищу место, где линия была перебита." /></label>
      <p className="hint">Опишите намерение; исход подтвердит рассказчик.</p>
      <div className="button-row">
        <Button className="button primary">Отправить</Button>
        <Button className="button secondary">В черновик</Button>
        <Button className="button" isDisabled>Недоступно</Button>
      </div>
      <div className="required"><span>Обязательное решение</span><strong>Кто понесёт древний ключ?</strong><Button className="text-button">Ответить →</Button></div>
      <div className="error-state" role="alert"><strong>Не удалось отправить</strong><span>Черновик сохранён. Повторите вручную.</span></div>
      <div className="chips"><span className="chip success">Подтверждено</span><span className="chip pending">Ожидание</span><span className="chip danger">Конфликт</span></div>
    </aside>
  );
}

function LobbyContent() {
  const players = [
    ['Эйра', 'Ильяс', 'Готова'], ['Торвен', 'Анна', 'Готов'], ['Мира', 'Саша', 'Заполняет персонажа'], ['—', 'Приглашение отправлено', 'Ожидание'],
  ];
  return (
    <section className="lobby-content">
      <div className="section-heading"><span className="kicker">Перед началом</span><h2>Соберите группу у стола</h2><p>Сессия начнётся, когда у каждого игрока будет завершён персонаж и включена готовность.</p></div>
      <div className="player-list">{players.map(([character, player, state]) => <article key={player}><span className="avatar">{character[0]}</span><div><strong>{character}</strong><small>{player}</small></div><span className={`status status-${state === 'Готова' || state === 'Готов' ? 'ready' : 'wait'}`}>{state}</span></article>)}</div>
      <div className="callout"><strong>До старта остался один шаг</strong><p>Мира ещё заполняет связи персонажа. Её черновик сохранён.</p><Button className="button primary">Напомнить</Button></div>
    </section>
  );
}

function CampaignContent() {
  return (
    <section className="campaign-content">
      <div className="section-heading"><span className="kicker">Кампания</span><h2>Тени над Вольным портом</h2><p>Город держится на обещаниях, долгах и старых печатях под мостовой.</p></div>
      <div className="campaign-grid">
        <article className="hero-card"><span>Следующая сессия</span><strong>Пятница · 20:00</strong><p>Старый акведук · 4 игрока · персонажи готовы</p><Button className="button primary">Продолжить кампанию</Button></article>
        <article><span>Последнее событие</span><strong>Печать под акведуком</strong><p>Эйра обнаружила, что новые руны скрывают старое предупреждение.</p></article>
        <article><span>Участники</span><strong>4 игрока</strong><p>3 готовы · 1 персонаж требует внимания</p></article>
        <article><span>Журнал</span><strong>28 подтверждённых событий</strong><p>Последняя сессия завершена 7 дней назад.</p></article>
      </div>
    </section>
  );
}

function ScreenContent({ screen }: { screen: Screen }) {
  if (screen === 'lobby') return <LobbyContent />;
  if (screen === 'campaign') return <CampaignContent />;
  return <><Story /><ComponentLab /></>;
}

function Header({ screen, variant }: { screen: Screen; variant: Variant }) {
  return (
    <header className="app-header">
      <div className="brand"><span className="brand-pixel" aria-hidden="true">◆</span><div><span>DWEngine</span><strong>Тени над Вольным портом</strong></div></div>
      <nav aria-label="Ключевые экраны">{screens.map((item) => <Button key={item.id} className={`nav-button ${screen === item.id ? 'active' : ''}`} onPress={() => updateParam('screen', item.id)}>{item.label}</Button>)}</nav>
      <div className="account"><i />Ильяс · Эйра</div>
      <span className="prototype-tag">PROTOTYPE #{variant}</span>
    </header>
  );
}

function VariantA({ screen }: { screen: Screen }) {
  return <div className="system system-a"><Header screen={screen} variant="A" /><main className={`screen screen-${screen}`}><ScreenContent screen={screen} /></main><footer className="frame-footer"><span>Сессия активна</span><span>Spotlight: Мира</span><span>4 панели открыто</span></footer></div>;
}

function VariantB({ screen }: { screen: Screen }) {
  return <div className="system system-b"><aside className="rail"><div className="rail-mark">DW</div>{screens.map((item, index) => <Button key={item.id} className={`rail-button ${screen === item.id ? 'active' : ''}`} onPress={() => updateParam('screen', item.id)}><span>0{index + 1}</span>{item.label}</Button>)}<div className="rail-state">LIVE<br />21:14</div></aside><Header screen={screen} variant="B" /><main className={`screen screen-${screen}`}><div className="console-title"><span>CAMPAIGN / SESSION-12</span><strong>{screens.find((item) => item.id === screen)?.label}</strong></div><ScreenContent screen={screen} /></main><footer className="frame-footer"><span>[ALT+1] LAUNCHER</span><span>[LIVE] POSITION 004218</span><span>LATENCY 42MS</span></footer></div>;
}

function VariantC({ screen }: { screen: Screen }) {
  return <div className="system system-c"><Header screen={screen} variant="C" /><div className="edition-mark"><span>Хроника №12</span><i /></div><main className={`screen screen-${screen}`}><ScreenContent screen={screen} /></main><footer className="frame-footer"><em>История продолжается</em><span>Пятница, 16 июля</span></footer></div>;
}

function Switcher({ variant, screen }: { variant: Variant; screen: Screen }) {
  const keys: Variant[] = ['A', 'B', 'C'];
  const go = useCallback((step: number) => updateParam('variant', keys[(keys.indexOf(variant) + step + keys.length) % keys.length]), [variant]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable) return;
      if (event.key === 'ArrowLeft') go(-1);
      if (event.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [go]);
  if (import.meta.env.PROD) return null;
  return <div className="prototype-switcher"><Button onPress={() => go(-1)} aria-label="Предыдущий вариант">←</Button><div><strong>{variant} · {variantMeta[variant].name}</strong><span>{variantMeta[variant].idea} · {screen}</span></div><Button onPress={() => go(1)} aria-label="Следующий вариант">→</Button></div>;
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  const rawVariant = params.get('variant');
  const rawScreen = params.get('screen');
  const variant: Variant = rawVariant === 'B' || rawVariant === 'C' ? rawVariant : 'A';
  const screen: Screen = rawScreen === 'lobby' || rawScreen === 'campaign' ? rawScreen : 'session';
  return <>{variant === 'A' && <VariantA screen={screen} />}{variant === 'B' && <VariantB screen={screen} />}{variant === 'C' && <VariantC screen={screen} />}<Switcher variant={variant} screen={screen} /></>;
}
