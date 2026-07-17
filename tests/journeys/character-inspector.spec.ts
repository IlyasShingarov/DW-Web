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

test('player opens Character inspector and returns focus from the full sheet', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('dwengine.scenarioId', 'first-confirmed-event');
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Открыть игровую сессию' }).click();
  await page.getByRole('button', { name: 'Войти как Алексей' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
  await page.locator('footer').getByRole('button', { name: 'Персонаж' }).click();

  await expect(page.getByLabel('Панель «Персонаж»')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Эйра' })).toBeVisible();
  await expect(page.getByText('Волшебница · уровень 4')).toBeVisible();
  await expect(page.getByLabel('Очки здоровья')).toHaveAttribute('aria-valuenow', '17');
  await expect(page.getByText('Подготовлена «Невидимая нить»').first()).toBeVisible();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'character-inspector-expanded.png');

  await page.getByRole('button', { name: 'Свернуть' }).click();
  await expect(page.getByLabel('Персонаж · компактно')).toBeVisible();
  await page.getByRole('button', { name: 'Раскрыть' }).click();

  await page.getByRole('button', { name: 'Открыть полный лист' }).click();
  await expect(page.getByRole('dialog', { name: 'Эйра' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Закрыть лист' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Открыть полный лист' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.locator('footer').getByRole('button', { name: 'Персонаж' })).toBeFocused();
  await expectAccessible(page);
});
