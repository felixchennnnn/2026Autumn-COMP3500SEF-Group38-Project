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
  // Wait until AuthProvider has a role and the login page is left; otherwise a
  // subsequent page.goto can cancel the in-flight sign-in request.
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

test('packer sees their assigned pick list', async ({ page }) => {
  await login(page, 'packer@wms.local');
  await expect(page).toHaveURL(/\/packer\/pick-lists/);
  await expect(page.getByRole('heading', { name: 'My Pick Lists' })).toBeVisible();
  await expect(page.getByText('PL-20261030-0001')).toBeVisible();
  await expect(page.getByText('ORD-20261030-0001')).toBeVisible();
});

test('packer can create, fill, and seal a package', async ({ page }) => {
  await login(page, 'packer@wms.local');
  await page.goto('/packer/orders/ORD-20261030-0002/pack');
  await expect(page.getByRole('heading', { name: 'Packing & Labeling' })).toBeVisible();

  await page.getByRole('button', { name: 'Create Package' }).click();
  const createDialog = page.getByRole('dialog');
  await expect(createDialog).toContainText('Create Package');
  await createDialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(createDialog).toBeHidden();
  await expect(page.getByRole('row').filter({ hasText: 'PKG-' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Add Items' }).click();
  const addDialog = page.getByRole('dialog');
  await expect(addDialog).toContainText('Add Items');
  await addDialog
    .getByRole('row')
    .filter({ hasText: 'SKU-001' })
    .getByRole('spinbutton')
    .fill('5');
  await addDialog
    .getByRole('row')
    .filter({ hasText: 'SKU-002' })
    .getByRole('spinbutton')
    .fill('3');
  await addDialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(addDialog).toBeHidden();

  await page.getByRole('button', { name: 'Seal' }).click();
  await expect(
    page.getByText('Seal this package? No more items can be added after sealing.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.locator('.ant-tag').filter({ hasText: 'Packed' }).first()).toBeVisible();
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

test('coordinator sees orders ready for dispatch and dispatch filters', async ({ page }) => {
  await login(page, 'coordinator@wms.local');
  await expect(page).toHaveURL(/\/coordinator\/orders/);
  await expect(page.getByRole('heading', { name: 'Orders Ready for Dispatch' })).toBeVisible();
  await expect(page.getByText('ORD-20261030-0003')).toBeVisible();

  await page.goto('/coordinator/dispatch-orders');
  await expect(page.getByRole('heading', { name: 'Dispatch Orders' })).toBeVisible();
  await expect(page.getByText('DSP-20261030-0002')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
});

test('manager can open master data and reservations', async ({ page }) => {
  await login(page, 'manager@wms.local');
  await page.goto('/manager/master-data');
  await expect(page.getByRole('heading', { name: 'Master Data' })).toBeVisible();
  await expect(page.getByText('SKU-001').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Locations' }).click();
  await expect(page.getByText('LOC-A1').first()).toBeVisible();

  await page.goto('/inventory');
  await expect(page.getByRole('tab', { name: 'Reservations' })).toBeVisible();
  await page.getByRole('tab', { name: 'Reservations' }).click();
  await expect(page.getByText('ORD-20261030-0001').first()).toBeVisible();

  await page.goto('/manager/labels');
  await expect(page.getByRole('heading', { name: 'Package Labels' })).toBeVisible();
  await expect(page.getByText('PKG-20261030-0001').first()).toBeVisible();
});

test('multi-role account can switch roles from the header', async ({ page }) => {
  await login(page, 'multi@wms.local');
  await expect(page).toHaveURL(/\/manager\/overview/);
  const roleSelect = page.getByRole('combobox', { name: 'Switch role' });
  await roleSelect.press('ArrowDown');
  await page
    .locator('.ant-select-dropdown .ant-select-item-option')
    .filter({ hasText: 'Logistics Coordinator' })
    .click();
  await expect(page).toHaveURL(/\/coordinator\/orders/);
  await expect(page.getByRole('heading', { name: 'Orders Ready for Dispatch' })).toBeVisible();
});

test('company admin manages its own company orders', async ({ page }) => {
  await login(page, 'muclothing@wms.local');
  await expect(page).toHaveURL(/\/company\/orders/);
  await expect(page.getByRole('heading', { name: 'Company Orders' })).toBeVisible();
  await expect(page.getByText('都大衣服公司（MU Clothing）').first()).toBeVisible();
  await expect(page.getByText('ORD-20261030-0001').first()).toBeVisible();
  await page.getByRole('button', { name: 'Create Order' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Create Company Order');
});

test('company can create an order from its own stock', async ({ page, browser }) => {
  await login(page, 'muclothing@wms.local');
  await expect(page).toHaveURL(/\/company\/orders/);
  await page.getByRole('button', { name: 'Create Order' }).first().click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Create Company Order');

  const skuSelect = dialog.getByLabel('SKU').first();
  await skuSelect.click();
  const option = page
    .locator('.ant-select-dropdown .ant-select-item-option')
    .filter({ hasText: 'SKU-001' })
    .first();
  await expect(option).toContainText('Available 80');
  await option.click();
  await dialog.getByLabel('Customer Email (optional)').fill('customer@wms.local');

  await dialog.getByRole('button', { name: 'Create Order' }).click();
  await expect(dialog).toBeHidden();

  const newOrderRow = page
    .getByRole('row')
    .filter({ hasText: 'Item One × 1' })
    .first();
  await expect(newOrderRow).toBeVisible();
  const newOrderNo = (await newOrderRow.getByRole('cell').first().innerText()).trim();
  await newOrderRow.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByText('Customer Email', { exact: true })).toBeVisible();
  await expect(page.getByText('customer@wms.local').first()).toBeVisible();

  const customerPage = await browser.newPage();
  await login(customerPage, 'customer@wms.local');
  await expect(customerPage.getByText(newOrderNo).first()).toBeVisible();
  await customerPage.close();
});

test('company admin sees company-owned inventory', async ({ page }) => {
  await login(page, 'muclothing@wms.local');
  await page.goto('/company/inventory');
  await expect(page.getByRole('heading', { name: 'Company Inventory' })).toBeVisible();
  await expect(page.getByText('SKU-001').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Receive Inbound' })).toBeVisible();
});

test('customer sees logistics progress and the pickup code', async ({ page }) => {
  await login(page, 'customer@wms.local');
  await expect(page).toHaveURL(/\/customer\/shipments/);
  await expect(page.getByRole('heading', { name: 'My Parcels' })).toBeVisible();
  await expect(page.getByText('Awaiting Pickup').first()).toBeVisible();
  await expect(page.getByText('Signed For').first()).toBeVisible();
  await expect(page.getByText('482913')).toBeVisible();

  const search = page.getByPlaceholder('Search order, tracking or pickup code');
  await search.fill('ORD-20261030-0007');
  await expect(page.getByText('482913')).toBeVisible();
  await search.fill('NO-SUCH-PARCEL');
  await expect(page.getByText('No parcels match your search')).toBeVisible();
  await search.fill('');

  await page.getByRole('button', { name: 'View Delivery Details' }).first().click();
  await expect(page.getByText(/Parcel Details/)).toBeVisible();
  await expect(page.getByText('Parcel Information')).toBeVisible();
});

test('login shows a localized message for an invalid email', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('wms.language', 'en');
  });
  await page.goto('/login');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Password').fill('Dev@12345');
  await page.getByRole('button', { name: 'Sign in with test account' }).click();

  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page.getByText(/Firebase: Error/)).toHaveCount(0);
});

test('dispatched package does not offer the void action', async ({ page }) => {
  await login(page, 'packer@wms.local');
  await page.goto('/packer/orders/ORD-20261030-0005/pack');

  await expect(page.getByText('PKG-20261030-0005')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Void Package' })).toHaveCount(0);
});

test('tracking shows the timeline and the map fallback', async ({ page }) => {
  await login(page, 'coordinator@wms.local');
  await page.goto('/tracking');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(
    page.getByText('Enter at least a dispatch, order or tracking number.'),
  ).toBeVisible();

  await page.getByPlaceholder('Dispatch No. DSP-...').fill('  DSP-20261030-0002  ');
  await page.getByRole('button', { name: 'Search' }).click();

  await expect(page.getByText('DSP-20261030-0002').first()).toBeVisible();
  await expect(page.getByText(/2026-10-30T/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Timeline' }).first().click();

  await expect(page.getByText('Delivery Timeline')).toBeVisible();
  await expect(page.getByText('Taipei Hub')).toBeVisible();
  await expect(page.getByText(/VITE_GOOGLE_MAPS_API_KEY/)).toBeVisible();
});
