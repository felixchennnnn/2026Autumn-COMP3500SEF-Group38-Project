import { expect, test, type Page } from '@playwright/test';

/**
 * Google sign-in, customer self-registration and Manager user provisioning
 * against the Auth emulator. The Auth emulator renders a mock Google account
 * picker, so no real Google credentials are needed in CI.
 */

async function useEnglish(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('wms.language', 'en');
  });
}

async function loginEmail(page: Page, email: string): Promise<void> {
  await useEnglish(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Dev@12345');
  await page.getByRole('button', { name: 'Sign in with test account' }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
}

async function googleSignIn(page: Page, email: string): Promise<void> {
  const popupPromise = page.waitForEvent('popup', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForTimeout(800);

  const existing = popup.getByText(email, { exact: false });
  if (await existing.count()) {
    await existing.first().click();
    return;
  }

  await popup.getByText('Add new account').click();
  await expect(popup.locator('#email-input')).toBeVisible();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#display-name-input').fill('E2E Google');
  await popup.locator('button[type="submit"]').first().click();
}

test('manager can provision a company/staff Google account', async ({ page }) => {
  await loginEmail(page, 'manager@wms.local');
  await page.goto('/manager/allowed-users');
  await expect(page.getByRole('heading', { name: 'User Access' })).toBeVisible();

  await page.getByRole('button', { name: 'Add user' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill('e2e.google@wms.local');
  await dialog.getByLabel('Name').fill('E2E Google');
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('User access saved')).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'e2e.google@wms.local' });
  await expect(row).toContainText('Active');
});

test('manager-provisioned Google account can sign in', async ({ page }) => {
  await useEnglish(page);
  await page.goto('/login');
  await googleSignIn(page, 'e2e.google@wms.local');
  await expect(page).toHaveURL(/\/inventory/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Inventory Operations' })).toBeVisible();
});

test('new Google account self-registers as a customer', async ({ page }) => {
  await useEnglish(page);
  await page.goto('/login');
  await googleSignIn(page, 'e2e.customer@wms.local');
  await expect(page).toHaveURL(/\/customer\/shipments/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'My Parcels' })).toBeVisible();
});

test('disabled customer cannot self-register again', async ({ page }) => {
  const email = 'e2e.disabled.customer@wms.local';

  await useEnglish(page);
  await page.goto('/login');
  await googleSignIn(page, email);
  await expect(page).toHaveURL(/\/customer\/shipments/, { timeout: 30_000 });
  await signOut(page);

  await loginEmail(page, 'manager@wms.local');
  await page.goto('/manager/allowed-users');
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('Self-service');
  await row.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.ant-switch').click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('User access saved')).toBeVisible();
  await signOut(page);

  await googleSignIn(page, email);
  await expect(
    page.getByText(/This account is disabled|This account cannot sign in/),
  ).toBeVisible({ timeout: 30_000 });
});
