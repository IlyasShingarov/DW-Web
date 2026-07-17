import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
}

async function screenshot(page: Page, projectName: string, name: string) {
  if (projectName === 'chromium') {
    await expect(page).toHaveScreenshot(name, {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.02,
    });
  }
}

async function openSeededSession(page: Page) {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('dwengine.scenarioId', 'first-confirmed-event');
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Открыть игровую сессию' }).click();
  await page.getByRole('button', { name: 'Войти как Алексей' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
}

async function expectNoPageOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight,
    };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

test('player switches to right-history preset, resets layout, and keeps panel set', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSeededSession(page);

  await expect(page.locator('[data-preset="history-center"]')).toBeVisible();
  await expect(page.getByText(/Пресет · центральная история/i)).toBeVisible();
  await expectAccessible(page);
  await expectNoPageOverflow(page);
  await screenshot(page, testInfo.project.name, 'preset-history-center-1280.png');

  const campaignName = await page.locator('.session-brand small').textContent();
  await page.getByRole('button', { name: 'История справа' }).click();

  await expect(page.locator('[data-preset="history-right"]')).toBeVisible();
  await expect(page.getByLabel('Закреплённая история')).toBeVisible();
  await expect(page.getByLabel('Рабочая область панелей')).toBeVisible();
  await expect(page.getByLabel('Закреплённая история')).toHaveAttribute(
    'data-accepts-panels',
    'false',
  );
  await expect(page.getByText(/Пресет · история справа/i)).toBeVisible();
  await expect(page.locator('footer').getByRole('button', { name: 'Сцена' })).toBeEnabled();
  await expect(page.locator('footer').getByRole('button', { name: 'Персонаж' })).toBeEnabled();
  await expect(page.locator('footer').getByRole('button', { name: 'Группа' })).toBeEnabled();
  await expect(page.getByLabel('Ширина закреплённой истории')).toHaveValue('40');

  const fixedHistory = page.getByLabel('Закреплённая история');
  const width = await fixedHistory.evaluate((node) => node.getBoundingClientRect().width);
  expect(width).toBeGreaterThanOrEqual(480);
  expect(width).toBeLessThanOrEqual(680);

  await page.getByLabel('Ширина закреплённой истории').fill('42');
  await expect(page.getByLabel('Ширина закреплённой истории')).toHaveValue('42');

  await page.locator('footer').getByRole('button', { name: 'Группа' }).click();
  await expect(page.getByLabel('Панель «Группа»')).toBeVisible();
  await expect(page.getByLabel('Рабочая область панелей').getByLabel('Панель «Группа»')).toBeVisible();
  await expect(
    page.getByLabel('Закреплённая история').getByLabel('Панель «Группа»'),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Раскладка' }).click();
  await expect(page.getByLabel('Допустимые зоны размещения')).toBeVisible();
  await page.getByRole('button', { name: 'Оставить свободно' }).click();
  await expect(page.getByRole('button', { name: 'Свободно', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Alt+l');
  await expect(page.getByLabel('Допустимые зоны размещения')).toHaveCount(0);

  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page.getByLabel('Ширина закреплённой истории')).toHaveValue('40');
  await expect(page.getByLabel('Панель «Сцена»')).toBeVisible();
  await expect(page.locator('.session-brand small')).toHaveText(campaignName ?? '');
  await expect(page.locator('[data-preset="history-right"]')).toBeVisible();

  await page.getByRole('button', { name: 'Вкладка' }).click();
  await expect(page.getByRole('button', { name: 'Вкладка' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Alt+r');
  await expect(page.getByRole('button', { name: 'Вкладка' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  await expectAccessible(page);
  await expectNoPageOverflow(page);
  await screenshot(page, testInfo.project.name, 'preset-history-right-1280.png');

  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect(page.locator('[data-preset="history-right"]')).toBeVisible();
  const wideWidth = await page
    .getByLabel('Закреплённая история')
    .evaluate((node) => node.getBoundingClientRect().width);
  expect(wideWidth).toBeLessThanOrEqual(680);
  await expectNoPageOverflow(page);
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'preset-history-right-2560.png');

  await page.getByRole('button', { name: 'Центральная история' }).click();
  await expect(page.locator('[data-preset="history-center"]')).toBeVisible();
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expectNoPageOverflow(page);
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'preset-history-center-2560.png');
  await page.locator('footer').getByRole('button', { name: 'Сцена' }).focus();
  await expect(page.locator('footer').getByRole('button', { name: 'Сцена' })).toBeFocused();
  await expectAccessible(page);
  await expectNoPageOverflow(page);
});
