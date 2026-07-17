import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { JOIN_INVITE_IDS } from '../../src/app/runtime/scenarios';

async function expectAccessible(page: Page) {
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
}

async function openJoinJourney(page: Page, storageKey: string) {
  await page.addInitScript(() => {
    window.localStorage.setItem('dw-journey', 'join-by-invitation');
  });
  await page.goto(`/join/${JOIN_INVITE_IDS.shortCode}?storage=${storageKey}`);
}

test('invited player joins, creates a character, continues after reload, and completes', async ({
  page,
}, testInfo) => {
  const storageKey = `join-${testInfo.project.name}-${Date.now()}`;
  await openJoinJourney(page, storageKey);

  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(page.getByText('Марта Лис')).toBeVisible();
  await expect(page.getByText(/4 из 5 мест/)).toBeVisible();
  await expectAccessible(page);
  if (testInfo.project.name === 'chromium') {
    await expect(page).toHaveScreenshot('invite-preview.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }

  await page.getByRole('button', { name: 'Продолжить со входом' }).click();
  await expect(page).toHaveURL(/\/sign-in\?returnTo=/);
  await expect(page.getByRole('heading', { name: 'Mock-вход' })).toBeVisible();
  await expect(
    page.getByText('После входа вернём вас к приглашению и проверим его ещё раз.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Войти как Марина' }).click();

  await expect(page).toHaveURL(new RegExp(`/join/${JOIN_INVITE_IDS.shortCode}`));
  await expect(page.getByText(/Приглашение проверено повторно/)).toBeVisible();
  await page.getByRole('button', { name: 'Подтвердить присоединение' }).click();

  await expect(page.getByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`/campaigns/${JOIN_INVITE_IDS.campaignId}/character`),
  );
  await expect(page.getByText(/Вы присоединились к кампании/)).toBeVisible();
  await expectAccessible(page);
  if (testInfo.project.name === 'chromium') {
    await expect(page).toHaveScreenshot('invite-character-entry.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }

  await page.getByLabel('Имя персонажа').fill('Эйра');
  await page.getByLabel('Класс').selectOption('wizard');
  await page.getByLabel('Облик').fill('Внимательный взгляд');
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
  await expect(page.getByLabel('Имя персонажа')).toHaveValue('Эйра');
  await expect(page.getByLabel('Облик')).toHaveValue('Внимательный взгляд');
  await expect(page.getByText(/Черновик восстановлен/)).toBeVisible();

  await page.getByLabel('Что привело вас в историю?').fill('Долг перед старым другом');
  await page.getByRole('button', { name: 'Завершить персонажа' }).click();

  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(page.getByText(/Лобби/)).toBeVisible();
  await expect(page.getByText(/Эйра/)).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`/campaigns/${JOIN_INVITE_IDS.campaignId}/lobby`),
  );
  await expectAccessible(page);
  if (testInfo.project.name === 'chromium') {
    await expect(page).toHaveScreenshot('invite-character-completed.png', {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }
});

test('two browser contexts keep isolated mock identities and local data', async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Isolation proof runs on Chromium');

  async function openContext(browserInstance: Browser, storageKey: string, path: string) {
    const context = await browserInstance.newContext({
      locale: 'ru-RU',
      timezoneId: 'Europe/Moscow',
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem('dw-journey', 'join-by-invitation');
    });
    await page.goto(`${path}?storage=${storageKey}`);
    return { context, page };
  }

  const ownerStorage = `owner-${Date.now()}`;
  const inviteeStorage = `invitee-${Date.now()}`;

  const owner = await openContext(
    browser,
    ownerStorage,
    `/join/${JOIN_INVITE_IDS.shortCode}`,
  );
  await owner.page.getByRole('button', { name: 'Продолжить со входом' }).click();
  await owner.page.getByRole('button', { name: 'Войти как Марта Лис' }).click();
  await expect(owner.page.getByText('Вы уже участвуете')).toBeVisible();
  await owner.page.getByRole('button', { name: 'Перейти к кампании' }).click();
  await expect(owner.page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(owner.page.getByText('Вы · владелец и участник')).toBeVisible();
  await expect(owner.page.getByText(JOIN_INVITE_IDS.shortCode, { exact: true })).toBeVisible();

  const invitee = await openContext(
    browser,
    inviteeStorage,
    `/join/${JOIN_INVITE_IDS.shortCode}`,
  );
  await invitee.page.getByRole('button', { name: 'Продолжить со входом' }).click();
  await invitee.page.getByRole('button', { name: 'Войти как Марина' }).click();
  await invitee.page.getByRole('button', { name: 'Подтвердить присоединение' }).click();
  await expect(invitee.page.getByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
  await expect(invitee.page.getByText(/как Марина/)).toBeVisible();
  await expect(invitee.page.getByText('Вы · владелец и участник')).toHaveCount(0);
  await expect(invitee.page.getByText(JOIN_INVITE_IDS.shortCode, { exact: true })).toHaveCount(0);

  await expect(owner.page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(owner.page.getByText('Вы · владелец и участник')).toBeVisible();

  await owner.context.close();
  await invitee.context.close();
});

test('invalid and full invitations stay on the join route with typed states', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('dw-journey', 'join-by-invitation');
  });
  await page.goto(`/join/ZZZZZZ?storage=invalid-${Date.now()}`);
  await expect(page.getByText('Код не найден')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Подтвердить присоединение' })).toHaveCount(0);

  await page.goto(`/join/${JOIN_INVITE_IDS.revokedCode}?storage=revoked-${Date.now()}`);
  await expect(page.getByText('Приглашение отозвано')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Подтвердить присоединение' })).toHaveCount(0);

  await page.goto(`/join/${JOIN_INVITE_IDS.unavailableCode}?storage=unavailable-${Date.now()}`);
  await expect(page.getByText('Приглашение сейчас недоступно')).toBeVisible();

  await page.goto(`/join/${JOIN_INVITE_IDS.fullCode}?storage=full-${Date.now()}`);
  await expect(page.getByText('В кампании нет свободных мест')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Полный караван' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/join/${JOIN_INVITE_IDS.fullCode}`));
});
