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

test('player opens Scene inspector and jumps to the related history place', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('dwengine.scenarioId', 'first-confirmed-event');
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Открыть игровую сессию' }).click();
  await page.getByRole('button', { name: 'Войти как Алексей' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Контекстный инспектор' })).toBeVisible();
  await expect(page.getByText('Печать теряет силу').first()).toBeVisible();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'scene-inspector-expanded.png');

  await page.getByRole('button', { name: 'Свернуть' }).click();
  await expect(page.getByLabel('Сцена · компактно')).toBeVisible();
  await page.getByRole('button', { name: 'Раскрыть' }).click();

  await page.getByRole('button', { name: 'Вкладка' }).click();
  await expect(page.getByRole('button', { name: 'Вкладка' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.locator('footer').getByRole('button', { name: 'Сцена' }).click();
  await expect(page.getByLabel('Панель «Сцена»')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('footer').getByRole('button', { name: 'Сцена' })).toBeFocused();

  await page.getByRole('button', { name: 'К месту в истории' }).click();
  await expect(page.locator('[data-event-id="event-seed-scene"]')).toBeFocused();
  await expectAccessible(page);
});
