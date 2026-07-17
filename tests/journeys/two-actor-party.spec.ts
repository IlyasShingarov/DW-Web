import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { LOBBY_IDS } from '../../src/app/runtime/scenarios';

type TestControl = {
  setPresence(input: {
    campaignId: string;
    playerId: string;
    presence: 'online' | 'reconnecting' | 'offline';
  }): Promise<void>;
  setSpotlight(input: { sessionId: string; characterName: string }): Promise<void>;
};

declare global {
  interface Window {
    __dwTestControl?: TestControl;
  }
}

async function expectAccessible(page: Page) {
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
}

async function openSharedContext(browser: Browser) {
  return browser.newContext({
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
}

test('two actors see shared Spotlight and presence without private leaks', async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Two-actor party gate runs on Chromium');

  const storageKey = `party-${Date.now()}`;
  const context = await openSharedContext(browser);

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
  const invitee = await openAs(`/campaigns/${LOBBY_IDS.campaignId}/lobby`);
  await invitee.getByRole('button', { name: 'Войти как Марина' }).click();

  await owner.getByRole('button', { name: 'Я готов' }).click();
  await invitee.getByRole('button', { name: 'Я готов' }).click();
  await expect(owner.getByRole('button', { name: 'Начать сессию' })).toBeEnabled({
    timeout: 10_000,
  });
  await owner.getByRole('button', { name: 'Начать сессию' }).click();
  await expect(owner).toHaveURL(/\/sessions\/session-/, { timeout: 10_000 });
  await expect(invitee).toHaveURL(/\/sessions\/session-/, { timeout: 10_000 });

  const sessionId = new URL(owner.url()).pathname.split('/').pop()!;

  await owner.locator('footer').getByRole('button', { name: 'Группа' }).click();
  await invitee.locator('footer').getByRole('button', { name: 'Группа' }).click();

  await expect(owner.getByLabel('Панель «Группа»')).toBeVisible();
  await expect(invitee.getByLabel('Панель «Группа»')).toBeVisible();
  await expect(owner.getByLabel('Участники группы')).toContainText('Мира');
  await expect(owner.getByLabel('Участники группы')).toContainText('Эйра');
  await expect(owner.getByText(/Мягкий фокус повествования.*не очередь хода/i)).toBeVisible();
  await expect(owner.getByText(/причина|admin/i)).toHaveCount(0);
  await expect(invitee.getByText(LOBBY_IDS.shortCode, { exact: true })).toHaveCount(0);

  await owner.waitForFunction(() => Boolean(window.__dwTestControl));
  await owner.evaluate(async (activeSessionId) => {
    await window.__dwTestControl!.setSpotlight({
      sessionId: activeSessionId,
      characterName: 'Эйра',
    });
  }, sessionId);

  await expect(owner.locator('.spotlight-banner')).toContainText('Эйра', { timeout: 5_000 });
  await expect(invitee.locator('.spotlight-banner')).toContainText('Эйра', { timeout: 5_000 });
  await expectAccessible(owner);
  await expectAccessible(invitee);

  await owner.close();
  await invitee.evaluate(
    async ({ campaignId }) => {
      await window.__dwTestControl!.setPresence({
        campaignId,
        playerId: 'player-owner',
        presence: 'offline',
      });
    },
    { campaignId: LOBBY_IDS.campaignId },
  );

  await expect(invitee.getByLabel('Участники группы')).toContainText('не в сети', {
    timeout: 5_000,
  });
  await expect(invitee.locator('.spotlight-banner')).toContainText('Эйра');

  if (testInfo.project.name === 'chromium') {
    await expect(invitee).toHaveScreenshot('party-two-actor-invitee.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }

  await context.close();
});
