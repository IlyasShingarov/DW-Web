import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('new owner creates a confirmed campaign and reloads its center', async ({ page }) => {
  const runId = `journey-${randomUUID()}`;
  await page.addInitScript((value) => {
    window.__DW_TEST_RUN_ID__ = value;
  }, runId);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Истории, которые помнят выбор' })).toBeVisible();
  await page.getByRole('link', { name: 'Создать кампанию' }).click();
  await expect(page).toHaveURL(/\/sign-in\?returnTo=/);
  await page.getByRole('button', { name: 'Войти как Алексей' }).click();

  await expect(page).toHaveURL('/campaigns/new?step=basics');
  await page.getByLabel('Название кампании').fill('Тени над Дорвилем');
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByLabel('Тон приключения')).toHaveValue('Героическое фэнтези');
  await expect(page.getByLabel('Ограничения контента')).toHaveValue(
    'Согласуем границы до первой сессии',
  );
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page
    .getByLabel('Что происходит в начале?')
    .fill('Колокол заброшенной башни звонит сам по себе.');
  await page.getByRole('button', { name: 'Проверить' }).click();
  await page.getByRole('button', { name: 'Создать кампанию' }).click();

  await expect(page.getByText('Подтверждено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(page).toHaveURL(/\/campaigns\/campaign-/);
  const trace = await page.evaluate(() => window.__DW_SCENARIO_CONTROL__?.getTrace());
  expect(trace?.filter((entry) => entry.operation === 'createCampaign')).toHaveLength(2);
  await page.evaluate(() => window.__DW_SCENARIO_CONTROL__?.assertSatisfied());

  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await expect(page).toHaveScreenshot('confirmed-campaign-center.png', {
    animations: 'disabled',
    fullPage: true,
  });

  const confirmedUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(confirmedUrl);
  await expect(page.getByText('Подтверждено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
});
