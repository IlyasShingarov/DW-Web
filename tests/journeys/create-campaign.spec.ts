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

test('new owner creates a confirmed campaign and reloads its center', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.localStorage.removeItem('dw-journey');
  });
  await page.goto('/');
  const homeHeading = page.getByRole('heading', { name: 'Истории, которые помнят выбор' });
  await expect(homeHeading).toBeFocused();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'public-home.png');
  const createLink = page.getByRole('link', { name: 'Создать кампанию' });
  if (testInfo.project.name === 'webkit') {
    await createLink.focus();
  } else {
    await page.keyboard.press('Tab');
  }
  await expect(createLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/sign-in\?returnTo=/);
  const signInHeading = page.getByRole('heading', { name: 'Mock-вход' });
  await expect(signInHeading).toBeFocused();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'mock-sign-in.png');
  const signInButton = page.getByRole('button', { name: 'Войти как Алексей' });
  if (testInfo.project.name === 'webkit') {
    await signInButton.focus();
  } else {
    await page.keyboard.press('Tab');
  }
  await expect(signInButton).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/campaigns/new?step=basics');
  await expect(page.getByRole('heading', { name: 'Основа кампании' })).toBeFocused();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  const nameInput = page.getByLabel('Название кампании');
  await expect(nameInput).toBeFocused();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'campaign-validation.png');
  await nameInput.fill('Тени над Дорвилем');
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByLabel('Тон приключения')).toHaveValue('Героическое фэнтези');
  await expect(page.getByLabel('Ограничения контента')).toHaveValue(
    'Согласуем границы до первой сессии',
  );
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page
    .getByLabel('Что происходит в начале?')
    .fill('Колокол заброшенной башни звонит сам по себе.');
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'campaign-review.png');
  await page.getByRole('button', { name: 'Создать кампанию' }).click();

  await expect(page.getByText('Подтверждено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  await expect(page).toHaveURL(/\/campaigns\/campaign-/);
  await expectAccessible(page);
  await screenshot(page, testInfo.project.name, 'confirmed-campaign-center.png');

  const confirmedUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(confirmedUrl);
  await expect(page.getByText('Подтверждено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
});
