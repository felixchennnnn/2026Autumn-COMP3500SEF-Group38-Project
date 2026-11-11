import { expect, test, type Page } from '@playwright/test';

/**
 * Browser E2E against the Firebase Emulator Suite.
 *
 * Run with:
 *   npm run build
 *   npm run test:e2e
 *
 * `test:e2e` uses `firebase emulators:exec`, seeds the emulator, and starts
 * Vite through playwright.config.ts.
 */
async function login(page: Page, email: string): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('wms.language', 'en');
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'WMS' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Dev@12345');
  await page.getByRole('button', { name: 'Sign in with test account' }).click();
}

test('packer sees their assigned pick list', async ({ page }) => {
  await login(page, 'packer@wms.local');
  await expect(page).toHaveURL(/\/packer\/pick-lists/);
  await expect(page.getByRole('heading', { name: 'My Pick Lists' })).toBeVisible();
  await expect(page.getByText('PL-20261030-0001')).toBeVisible();
  await expect(page.getByText('ORD-20261030-0001')).toBeVisible();
});

test('warehouse staff can open inventory operations', async ({ page }) => {
  await login(page, 'staff@wms.local');
  await expect(page).toHaveURL(/\/inventory/);
  await expect(page.getByRole('heading', { name: 'Inventory Operations' })).toBeVisible();
  await expect(page.getByText('SKU-001').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Inbound' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Put-away' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Cycle Count' })).toBeVisible();
});

test('coordinator sees orders ready for dispatch', async ({ page }) => {
  await login(page, 'coordinator@wms.local');
  await expect(page).toHaveURL(/\/coordinator\/orders/);
  await expect(page.getByRole('heading', { name: 'Orders Ready for Dispatch' })).toBeVisible();
  await expect(page.getByText('ORD-20261030-0003')).toBeVisible();
});

test('tracking shows the timeline and the map fallback', async ({ page }) => {
  await login(page, 'coordinator@wms.local');
  await page.goto('/tracking');
  await page.getByPlaceholder('Dispatch No. DSP-...').fill('DSP-20261030-0002');
  await page.getByRole('button', { name: 'Search' }).click();

  await expect(page.getByText('DSP-20261030-0002').first()).toBeVisible();
  await page.getByRole('button', { name: 'Timeline' }).first().click();

  await expect(page.getByText('Delivery Timeline')).toBeVisible();
  await expect(page.getByText('Taipei Hub')).toBeVisible();
  await expect(page.getByText(/VITE_GOOGLE_MAPS_API_KEY/)).toBeVisible();
});
