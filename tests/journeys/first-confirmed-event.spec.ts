import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function expectAccessible(page: import('@playwright/test').Page) {
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
}

async function screenshot(
  page: import('@playwright/test').Page,
  projectName: string,
  name: string,
) {
  if (projectName === 'chromium') {
    await expect(page).toHaveScreenshot(name, {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }
}

test('player confirms the first game event in a seeded session', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('dwengine.scenarioId', 'first-confirmed-event');
  });
  await page.goto('/');
  const openSession = page.getByRole('link', { name: 'Открыть игровую сессию' });
  await expect(page.getByRole('heading', { name: 'Истории, которые помнят выбор' })).toBeFocused();
  await expectAccessible(page);
  if (testInfo.project.name === 'webkit') {
    await openSession.focus();
  } else {
    await page.keyboard.press('Tab');
  }
  await expect(openSession).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/\/sign-in/);
  const signInButton = page.getByRole('button', { name: 'Войти как Алексей' });
  await expect(page.getByRole('heading', { name: 'Mock-вход' })).toBeFocused();
  if (testInfo.project.name === 'webkit') {
    await signInButton.focus();
  } else {
    await page.keyboard.press('Tab');
  }
  await expect(signInButton).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/\/sessions\/session-seed-aqueduct/);
  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
  await expect(page.locator('.session-header')).toBeVisible();
  await expect(page.locator('.session-footer')).toBeVisible();
  await expect(page.getByText(/Каменная дверь поддаётся не сразу/)).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Контекстный инспектор' })).toBeVisible();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'seeded-session-ready.png');

  const intent = 'Я осторожно поворачиваю ключ, удерживая вторую руку на руне.';
  const intentField = page.getByLabel(/Что намерена сделать Эйра/);
  await intentField.fill(intent);
  await page.getByRole('button', { name: 'Выразить намерение' }).click();

  await expect(page.getByLabel('Игровая история').getByText(intent)).toBeVisible();
  await expect(page.getByText(/Камень тихо отвечает/)).toBeVisible();
  await expect(page.getByLabel('Неподтверждённый текст рассказчика')).toHaveCount(0);
  await expect(intentField).toHaveValue('');
  await expect(page.getByText(/Черновик сохраняется локально/)).toBeVisible();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'first-event-confirmed.png');

  await page.reload();
  await expect(page).toHaveURL(/\/sessions\/session-seed-aqueduct/);
  await expect(page.getByLabel('Игровая история').getByText(intent)).toBeVisible();
  await expect(page.getByText(/Камень тихо отвечает/)).toBeVisible();
  await expect(page.getByLabel('Игровая история').getByText(intent)).toHaveCount(1);
});
