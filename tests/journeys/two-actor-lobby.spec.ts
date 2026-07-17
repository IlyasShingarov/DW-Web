import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { LOBBY_IDS } from '../../src/app/runtime/scenarios';

async function expectAccessible(page: Page) {
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
}

async function openLobbyPage(browser: Browser, storageKey: string) {
  const context = await browser.newContext({
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  // Share the same storage so both actors see one mock runtime.
  // Playwright isolates BrowserContexts; use two pages in one context instead.
  return context;
}

test('owner and invitee mark ready and enter one shared session', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Two-actor lobby gate runs on Chromium');

  const storageKey = `lobby-${Date.now()}`;
  // One Playwright BrowserContext, two pages: IndexedDB must be shared for one
  // mock runtime, while sessionStorage keeps tab-scoped identities.
  const context = await openLobbyPage(browser, storageKey);

  async function openAs(path: string) {
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem('dw-journey', 'two-actor-lobby');
    });
    await page.goto(`${path}?storage=${storageKey}`);
    return page;
  }

  const owner = await openAs(`/campaigns/${LOBBY_IDS.campaignId}/lobby`);
  await owner.getByRole('button', { name: 'Войти как Марта Лис' }).click();
  await expect(owner.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(owner.getByText(/Лобби/)).toBeVisible();
  await expect(owner.getByRole('button', { name: 'Начать сессию' })).toBeDisabled();
  await expect(owner.getByText(/ещё не отметил готовность/)).toBeVisible();
  await expect(owner.getByLabel('Участники лобби')).toContainText('Персонаж: завершён');
  await expect(owner.getByLabel('Участники лобби')).toContainText('Связь:');
  await expect(owner.getByText(/Свободные места/)).toBeVisible();
  await expectAccessible(owner);
  if (testInfo.project.name === 'chromium') {
    await expect(owner).toHaveScreenshot('lobby-owner-blocked.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }

  const invitee = await openAs(`/campaigns/${LOBBY_IDS.campaignId}/lobby`);
  await invitee.getByRole('button', { name: 'Войти как Марина' }).click();
  await expect(invitee.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(invitee.getByRole('button', { name: 'Начать сессию' })).toHaveCount(0);
  await expect(invitee.getByText(/запуск сессии вам недоступен/i)).toBeVisible();
  await expect(invitee.getByText(LOBBY_IDS.shortCode, { exact: true })).toHaveCount(0);

  await owner.getByRole('button', { name: 'Я готов' }).click();
  await invitee.getByRole('button', { name: 'Я готов' }).click();

  await expect(owner.getByText(/Все присоединившиеся игроки готовы/)).toBeVisible({
    timeout: 10_000,
  });
  await expect(owner.getByRole('button', { name: 'Начать сессию' })).toBeEnabled();

  await owner.getByRole('button', { name: 'Начать сессию' }).click();
  await expect(owner).toHaveURL(/\/sessions\/session-/, { timeout: 10_000 });
  await expect(invitee).toHaveURL(/\/sessions\/session-/, { timeout: 10_000 });

  const ownerSessionUrl = owner.url();
  const inviteeSessionUrl = invitee.url();
  expect(new URL(ownerSessionUrl).pathname).toBe(new URL(inviteeSessionUrl).pathname);

  await expect(owner.getByText(/Сессия активна/)).toBeVisible();
  await expect(invitee.getByText(/Сессия активна/)).toBeVisible();
  await expect(owner.locator('.session-account')).toContainText('Мира');
  await expect(invitee.locator('.session-account')).toContainText('Эйра');
  await expectAccessible(owner);
  await expectAccessible(invitee);
  if (testInfo.project.name === 'chromium') {
    await expect(owner).toHaveScreenshot('session-started-owner.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }

  await context.close();
});

test('lobby route requires sign-in and keeps invitation codes private', async ({ page }) => {
  const storageKey = `lobby-auth-${Date.now()}`;
  await page.addInitScript(() => {
    window.localStorage.setItem('dw-journey', 'two-actor-lobby');
  });
  await page.goto(`/campaigns/${LOBBY_IDS.campaignId}/lobby?storage=${storageKey}`);
  await expect(page).toHaveURL(/\/sign-in\?returnTo=/);
  await page.getByRole('button', { name: 'Войти как Марина' }).click();
  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(page.getByText(LOBBY_IDS.shortCode, { exact: true })).toHaveCount(0);
  await expectAccessible(page);
});
