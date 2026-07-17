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

test('player opens Party inspector with soft Spotlight and returns focus to launcher', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('dwengine.scenarioId', 'first-confirmed-event');
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Открыть игровую сессию' }).click();
  await page.getByRole('button', { name: 'Войти как Алексей' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
  await page.locator('footer').getByRole('button', { name: 'Группа' }).click();

  await expect(page.getByLabel('Панель «Группа»')).toBeVisible();
  await expect(page.getByText(/Мягкий фокус повествования/)).toBeVisible();
  await expect(page.getByText(/не очередь хода/i)).toBeVisible();
  await expect(page.getByLabel('Участники группы')).toContainText('Мира');
  await expect(page.getByLabel('Участники группы')).toContainText('Эйра');
  await expect(page.getByLabel('Участники группы')).toContainText('Spotlight');
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'party-inspector-expanded.png');

  await page.getByRole('button', { name: 'Свернуть' }).click();
  await expect(page.getByLabel('Группа · компактно')).toBeVisible();
  await page.getByRole('button', { name: 'Раскрыть' }).click();

  await page.getByRole('button', { name: /Эйра.*Волшебница/ }).click();
  await page.getByRole('button', { name: 'Перейти к участнику' }).click();
  await expect(page.getByLabel('Панель «Персонаж»')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();

  await page.locator('footer').getByRole('button', { name: 'Группа' }).click();
  await expect(page.getByLabel('Панель «Группа»')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('footer').getByRole('button', { name: 'Группа' })).toBeFocused();
  await expectAccessible(page);
});
