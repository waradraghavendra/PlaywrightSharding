import { test, expect } from '@playwright/test';

test('Login4 to ScriptedQA', async ({ page }) => {
  await page.goto('https://www.scriptedqa.com/');
  await page.getByPlaceholder('Username').click();
  await page.getByPlaceholder('Username').fill('admin');
  await page.getByPlaceholder('Username').press('Tab');
  await page.getByPlaceholder('Password').fill('Pass@9211');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('https://www.scriptedqa.com/home');
});
