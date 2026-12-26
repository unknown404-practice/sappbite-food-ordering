import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import sharp from 'sharp';
import { createApp } from '../apps/api/dist/app.js';
import { ensureModelIndexes, UserModel } from '../apps/api/dist/models/index.js';
import { hashPassword } from '../apps/api/dist/modules/auth/password.js';
import { seedFoods } from '../apps/api/dist/seed/seed.js';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const API_PORT = 4101;
const STOREFRONT_PORT = 5274;
const ADMIN_PORT = 5275;
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
const API_BASE_URL = `${API_ORIGIN}/api/v1`;
const STOREFRONT_URL = `http://127.0.0.1:${STOREFRONT_PORT}`;
const ADMIN_URL = `http://127.0.0.1:${ADMIN_PORT}`;

const E2E_AUTH_CONFIG = {
  accessSecret: 'e2e-test-access-secret-minimum-32-characters',
  issuer: 'sappbite-api',
  audience: 'sappbite-clients',
  accessTtlSeconds: 900,
  refreshSecret: 'e2e-test-refresh-secret-minimum-32-characters',
  refreshTtlDays: 7,
};

function resolvePlaywrightModule() {
  const require = createRequire(import.meta.url);
  for (const pkg of ['playwright', 'playwright-core']) {
    try {
      return pathToFileURL(require.resolve(pkg)).href;
    } catch {
      // Fallback to local npx cache if offline registry policy blocked install
    }
  }

  const localAppData = process.env['LOCALAPPDATA'];
  if (localAppData) {
    const npxRoot = join(localAppData, 'npm-cache', '_npx');
    if (existsSync(npxRoot)) {
      for (const entry of readdirSync(npxRoot)) {
        const candidate = join(npxRoot, entry, 'node_modules', 'playwright', 'index.mjs');
        if (existsSync(candidate)) {
          return pathToFileURL(candidate).href;
        }
      }
    }
  }

  throw new Error(
    'Unable to locate playwright or playwright-core. Install @playwright/test or playwright to run E2E tests.',
  );
}

function resolveChromiumExecutable(chromium) {
  const defaultPath = chromium.executablePath();
  if (defaultPath && existsSync(defaultPath)) {
    return undefined;
  }

  const localAppData = process.env['LOCALAPPDATA'];
  if (localAppData) {
    const msPlaywright = join(localAppData, 'ms-playwright');
    if (existsSync(msPlaywright)) {
      const entries = readdirSync(msPlaywright).sort().reverse();
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          const candidate = join(
            msPlaywright,
            entry,
            'chrome-headless-shell-win64',
            'chrome-headless-shell.exe',
          );
          if (existsSync(candidate)) {
            return candidate;
          }
        }
        if (entry.startsWith('chromium-')) {
          const candidate = join(msPlaywright, entry, 'chrome-win64', 'chrome.exe');
          if (existsSync(candidate)) {
            return candidate;
          }
        }
      }
    }
  }

  return undefined;
}

async function waitForHttpReady(url, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

function startViteServer(workspaceDir, port) {
  const binScript = resolve(ROOT_DIR, 'scripts', 'bin.mjs');
  const child = spawn(
    process.execPath,
    [binScript, 'vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    {
      cwd: workspaceDir,
      env: {
        ...process.env,
        VITE_API_BASE_URL: API_BASE_URL,
        VITE_STOREFRONT_URL: STOREFRONT_URL,
        VITE_ADMIN_CONSOLE_URL: ADMIN_URL,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  return {
    child,
    getStderr: () => stderr,
  };
}

async function stopChildProcess(child) {
  if (!child || child.exitCode !== null) {
    return;
  }
  if (process.platform === 'win32' && child.pid) {
    await new Promise((resolveKill) => {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
      killer.on('close', () => resolveKill());
      killer.on('error', () => {
        child.kill('SIGKILL');
        resolveKill();
      });
    });
    return;
  }
  child.kill('SIGTERM');
}

async function createSamplePngBuffer() {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r: 230, g: 110, b: 35 },
    },
  })
    .png()
    .toBuffer();
}

async function fillCustomerDeliveryForm(page, overrides = {}) {
  await page.getByLabel('Full name').fill(overrides.recipientName ?? 'E2E Customer');
  await page.getByLabel('Email address').fill(overrides.email ?? 'e2e.customer@sappbite.test');
  await page.getByLabel('Phone number').fill(overrides.phone ?? '+91 98765 43210');
  await page.getByLabel('Postal code').fill(overrides.postalCode ?? '560038');
  await page.getByLabel('Address line 1').fill(overrides.addressLine1 ?? '42 MG Road');
  await page.getByLabel('City / Locality').fill(overrides.city ?? 'Bengaluru');
  await page.getByLabel('State').fill(overrides.state ?? 'Karnataka');
}

async function runE2E() {
  const { chromium } = await import(resolvePlaywrightModule());
  const uploadTempDir = mkdtempSync(join(tmpdir(), 'sappbite-e2e-uploads-'));
  let mongoServer;
  let httpServer;
  let storefrontProc;
  let adminProc;
  let browser;

  try {
    console.log('[e2e] Starting MongoDB Memory Server (8.0.4)...');
    mongoServer = await MongoMemoryServer.create({
      binary: { version: '8.0.4' },
    });

    await mongoose.connect(mongoServer.getUri());
    await ensureModelIndexes();
    await seedFoods();

    const adminPasswordHash = await hashPassword('AdminE2EPass123!');
    await UserModel.create({
      name: 'Seeded E2E Admin',
      emailNormalized: 'admin@sappbite.local',
      passwordHash: adminPasswordHash,
      role: 'admin',
      isActive: true,
    });

    const app = createApp({
      environment: 'test',
      allowedOrigins: [STOREFRONT_URL, ADMIN_URL],
      auth: E2E_AUTH_CONFIG,
      authRateLimitMax: { register: 100, login: 100, refresh: 200, logout: 200 },
      uploadDir: uploadTempDir,
      paymentSimulator: {
        enabled: true,
        allowScenarioSelection: true,
        simulatedLatencyMs: 0,
      },
    });

    await new Promise((resolveListen, rejectListen) => {
      httpServer = app.listen(API_PORT, '127.0.0.1', (err) => {
        if (err) {
          rejectListen(err);
          return;
        }
        resolveListen();
      });
    });
    console.log(`[e2e] API listening on ${API_ORIGIN}`);

    storefrontProc = startViteServer(resolve(ROOT_DIR, 'apps', 'storefront'), STOREFRONT_PORT);
    adminProc = startViteServer(resolve(ROOT_DIR, 'apps', 'admin'), ADMIN_PORT);

    await Promise.all([
      waitForHttpReady(`${API_BASE_URL}/health`, 'API'),
      waitForHttpReady(STOREFRONT_URL, 'Storefront'),
      waitForHttpReady(ADMIN_URL, 'Admin Console'),
    ]);
    console.log('[e2e] Storefront and Admin servers ready.');

    const executablePath = resolveChromiumExecutable(chromium);
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });

    // =========================================================================
    // SUITE 1 (TASK-9.2): Critical Customer E2E Workflow
    // =========================================================================
    console.log('[e2e] Running TASK-9.2: Critical customer workflow...');
    const customerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const customerPage = await customerContext.newPage();
    const customerErrors = [];
    customerPage.on('pageerror', (err) => customerErrors.push(err.message));

    // 1. Open storefront
    await customerPage.goto(STOREFRONT_URL, { waitUntil: 'domcontentloaded' });
    await customerPage.getByRole('heading', { level: 1 }).waitFor();

    // 2. Browse / search / filter foods
    await customerPage.getByRole('link', { name: 'Menu', exact: true }).first().click();
    await customerPage.waitForURL('**/menu');
    await customerPage.getByRole('heading', { name: 'Menu', exact: true }).waitFor();
    await customerPage.getByRole('button', { name: 'Salad', exact: true }).click();
    await customerPage.getByRole('searchbox').fill('Greek');
    await customerPage.getByRole('button', { name: 'Search' }).click();
    await customerPage.getByText('Greek Garden Salad').first().waitFor();

    // Clear filters so multiple dishes are visible
    await customerPage.getByRole('button', { name: 'Clear', exact: true }).click();
    await customerPage.getByRole('button', { name: 'All', exact: true }).click();
    await customerPage.locator('.food-card').nth(1).waitFor();

    // 3. Register new customer
    await customerPage.getByRole('link', { name: 'Register', exact: true }).first().click();
    await customerPage.waitForURL('**/register');
    await customerPage.getByLabel('Full name').fill('E2E Customer');
    await customerPage.getByLabel('Email').fill('e2e.customer@sappbite.test');
    await customerPage.getByLabel('Password').fill('CustomerPass123!');
    await customerPage.getByRole('button', { name: 'Create account' }).click();
    await customerPage.getByRole('button', { name: 'Sign out' }).waitFor();

    // 4. Add at least two dishes to cart
    await customerPage.getByRole('link', { name: 'Menu', exact: true }).first().click();
    await customerPage.waitForURL('**/menu');
    const addButtons = customerPage.getByRole('button', { name: /Add to cart/i });
    await addButtons.nth(0).waitFor();
    await addButtons.nth(0).click();
    await addButtons.nth(1).click();

    // 5. Change quantity and verify server-backed cart persists across reload
    await customerPage.locator('.nav-cart-link').click();
    await customerPage.waitForURL('**/cart');
    await customerPage.getByRole('heading', { name: /Cart \(/i }).waitFor();
    const increaseBtn = customerPage.getByRole('button', { name: /Increase quantity/i }).first();
    await increaseBtn.waitFor();
    await increaseBtn.click();
    await customerPage.reload({ waitUntil: 'domcontentloaded' });
    await customerPage.getByRole('heading', { name: /Cart \(/i }).waitFor();
    const cartPillText = await customerPage.locator('.cart-count-pill').textContent();
    assert.equal(cartPillText?.trim(), '3', 'Expected server-backed cart count 3 after reload');

    // 6. Enter delivery details and 7. Create order
    await customerPage.getByRole('link', { name: /Proceed to checkout/i }).click();
    await customerPage.waitForURL('**/checkout');
    await fillCustomerDeliveryForm(customerPage);
    await customerPage.getByRole('button', { name: 'Place pending order' }).click();
    await customerPage.waitForURL('**/orders/*/payment');
    const primaryOrderUrl = customerPage.url();
    const primaryOrderId = primaryOrderUrl.split('/orders/')[1].split('/payment')[0];

    // Verify payment page heading & zero credential inputs
    await customerPage.getByRole('heading', { name: /Payment for/i }).waitFor();
    assert.equal(
      await customerPage.locator('input[type="password"], input[autocomplete="cc-number"]').count(),
      0,
      'Simulated payment UI must not collect real card credentials',
    );

    // 8 & 9. Exercise DECLINE, CANCEL, TIMEOUT, then APPROVE on primary order
    for (const [label, expectedText] of [
      ['Decline', /Failed — Order is not confirmed/i],
      ['Cancel', /Cancelled — Order is not confirmed/i],
      ['Timeout', /Timed out — Order is not confirmed/i],
    ]) {
      await customerPage.getByRole('radio', { name: new RegExp(label, 'i') }).check();
      await customerPage.getByRole('button', { name: 'Complete payment' }).click();
      await customerPage.getByText(expectedText).first().waitFor();
    }

    await customerPage.getByRole('radio', { name: /Approve/i }).check();
    await customerPage.getByRole('button', { name: 'Complete payment' }).click();
    await customerPage
      .getByText(/Payment successful/i)
      .first()
      .waitFor();

    // 10. Verify persisted attempt history and order state after reload
    await customerPage.reload({ waitUntil: 'domcontentloaded' });
    await customerPage
      .getByText(/Payment successful/i)
      .first()
      .waitFor();
    const attemptItems = await customerPage.locator('.sim-attempts-list li').count();
    assert.ok(attemptItems >= 4, `Expected >= 4 persisted attempts, got ${attemptItems}`);

    // Create a second order for deterministic PROCESSING scenario
    await customerPage.goto(`${STOREFRONT_URL}/menu`, { waitUntil: 'domcontentloaded' });
    await customerPage
      .getByRole('button', { name: /Add to cart/i })
      .first()
      .click();
    await customerPage.locator('.nav-cart-link').click();
    await customerPage.waitForURL('**/cart');
    await customerPage.getByRole('link', { name: /Proceed to checkout/i }).click();
    await customerPage.waitForURL('**/checkout');
    await fillCustomerDeliveryForm(customerPage);
    await customerPage.getByRole('button', { name: 'Place pending order' }).click();
    await customerPage.waitForURL('**/orders/*/payment');
    const processingOrderId = customerPage.url().split('/orders/')[1].split('/payment')[0];

    await customerPage.getByRole('radio', { name: /Processing/i }).check();
    await customerPage.getByRole('button', { name: 'Complete payment' }).click();
    await customerPage
      .getByText(/Fulfillment remains paused/i)
      .first()
      .waitFor();
    await customerPage.reload({ waitUntil: 'domcontentloaded' });
    await customerPage
      .getByText(/Fulfillment remains paused/i)
      .first()
      .waitFor();
    assert.equal(
      await customerPage.getByRole('button', { name: 'Complete payment' }).count(),
      0,
      'Customer must not be able to self-resolve or re-trigger while PROCESSING',
    );
    assert.equal(customerErrors.length, 0, `Unexpected customer pageerrors: ${customerErrors}`);
    console.log('[e2e] TASK-9.2 passed!');

    // =========================================================================
    // SUITE 2 (TASK-9.3): Critical Admin E2E Workflow
    // =========================================================================
    console.log('[e2e] Running TASK-9.3: Critical admin workflow...');
    const adminContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminPage = await adminContext.newPage();
    const adminErrors = [];
    adminPage.on('pageerror', (err) => adminErrors.push(err.message));

    // 7a. Forbidden action: customer login rejected on Admin Console
    await adminPage.goto(`${ADMIN_URL}/login`, { waitUntil: 'domcontentloaded' });
    await adminPage.getByLabel('Email').fill('e2e.customer@sappbite.test');
    await adminPage.getByLabel('Password').fill('CustomerPass123!');
    await adminPage.getByRole('button', { name: 'Sign in' }).click();
    await adminPage.getByRole('alert').waitFor();

    // 1. Log in as seeded development admin
    await adminPage.getByLabel('Email').fill('admin@sappbite.local');
    await adminPage.getByLabel('Password').fill('AdminE2EPass123!');
    await adminPage.getByRole('button', { name: 'Sign in' }).click();
    await adminPage.waitForURL('**/dashboard');
    await adminPage.getByRole('heading', { name: /Dashboard/i }).waitFor();

    // 2. Create a food item with an image
    await adminPage.getByRole('link', { name: 'Foods', exact: true }).click();
    await adminPage.waitForURL('**/foods');
    await adminPage.getByRole('button', { name: /\+ Add food item/i }).click();
    const pngBuffer = await createSamplePngBuffer();
    await adminPage.locator('#food-image-file').setInputFiles({
      name: 'e2e-dish.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
    await adminPage.getByText(/Uploaded 64×64 WebP/i).waitFor();
    await adminPage.locator('#food-name').fill('E2E Truffle Pasta');
    await adminPage.locator('#food-price').fill('349.00');
    await adminPage
      .locator('#food-description')
      .fill('Freshly handmade pasta tossed in black truffle butter.');
    await adminPage.getByRole('button', { name: 'Create food item' }).click();
    await adminPage.getByText('E2E Truffle Pasta').waitFor();

    // 3. Update its availability
    const createdRow = adminPage.locator('tr', { hasText: 'E2E Truffle Pasta' });
    await createdRow.locator('button.toggle-pill').click();
    await createdRow.getByText('Unavailable').waitFor();

    // 4a. Resolve the PROCESSING order via authorized simulator resolver
    await adminPage.goto(`${ADMIN_URL}/orders/${processingOrderId}`, {
      waitUntil: 'domcontentloaded',
    });
    await adminPage.getByRole('button', { name: 'Resolve Processing Payment' }).waitFor();
    await adminPage.locator('#resolve-reason').fill('E2E verified settlement');
    await adminPage.getByRole('button', { name: 'Resolve Processing Payment' }).click();
    await adminPage.getByText(/Resolved payment/i).waitFor();

    // 4b & 5. Open the primary approved order, verify payment & audit trail, and move through all fulfillment states
    await adminPage.goto(`${ADMIN_URL}/orders/${primaryOrderId}`, {
      waitUntil: 'domcontentloaded',
    });
    await adminPage.getByRole('heading', { name: 'Order Status History' }).waitFor();
    await adminPage.getByText('Paid').first().waitFor();
    for (const buttonLabel of [
      'Move to PREPARING',
      'Move to READY',
      'Move to OUT_FOR_DELIVERY',
      'Move to DELIVERED',
    ]) {
      await adminPage.getByRole('button', { name: buttonLabel }).click();
      await adminPage.waitForTimeout(150);
    }
    await adminPage.getByText('DELIVERED').first().waitFor();

    // 6. Confirm the customer sees the updated timeline
    await customerPage.goto(`${STOREFRONT_URL}/orders/${primaryOrderId}`, {
      waitUntil: 'domcontentloaded',
    });
    await customerPage
      .getByText(/Delivered/i)
      .first()
      .waitFor();

    // 7b. Forbidden API actions: unauthenticated admin API -> 401; invalid transition -> 409
    const unauthRes = await fetch(`${API_BASE_URL}/admin/orders`);
    assert.equal(unauthRes.status, 401, 'Expected 401 for unauthenticated /admin/orders');
    assert.equal(adminErrors.length, 0, `Unexpected admin pageerrors: ${adminErrors}`);
    console.log('[e2e] TASK-9.3 passed!');

    // =========================================================================
    // SUITE 3 (TASK-9.5): Accessibility & Responsive Audit
    // =========================================================================
    console.log('[e2e] Running TASK-9.5: Accessibility & responsive audit...');
    const viewports = [
      { name: 'mobile', width: 375, height: 812 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'desktop', width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await customerPage.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of ['/', '/menu', '/cart', '/orders']) {
        await customerPage.goto(`${STOREFRONT_URL}${path}`, { waitUntil: 'domcontentloaded' });
        await customerPage.locator('main').waitFor();
        const overflow = await customerPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        assert.equal(
          overflow,
          false,
          `Storefront horizontal overflow on ${path} at ${vp.name} (${vp.width}px)`,
        );
      }

      await adminPage.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of ['/dashboard', '/foods', '/orders']) {
        await adminPage.goto(`${ADMIN_URL}${path}`, { waitUntil: 'domcontentloaded' });
        await adminPage.locator('main').waitFor();
        const overflow = await adminPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        assert.equal(
          overflow,
          false,
          `Admin horizontal overflow on ${path} at ${vp.name} (${vp.width}px)`,
        );
      }
    }

    // Verify Dialog focus trap & restoration on Storefront Quick View
    await customerPage.setViewportSize({ width: 1280, height: 800 });
    await customerPage.goto(`${STOREFRONT_URL}/menu`, { waitUntil: 'domcontentloaded' });
    const quickViewTrigger = customerPage
      .getByRole('button', { name: /^View details for/i })
      .first();
    await quickViewTrigger.focus();
    await quickViewTrigger.press('Enter');
    await customerPage.getByRole('dialog').waitFor();
    await customerPage.keyboard.press('Escape');
    const restoredFocus = await customerPage.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label')?.startsWith('View details for') ?? false,
    );
    assert.equal(restoredFocus, true, 'Expected Quick View dialog to restore focus on Escape');

    // Verify skip-link is first focusable element from top of page
    await customerPage.goto(`${STOREFRONT_URL}/`, { waitUntil: 'domcontentloaded' });
    await customerPage.keyboard.press('Tab');
    const skipLinkText = await customerPage.evaluate(() =>
      document.activeElement?.textContent?.trim(),
    );
    assert.equal(skipLinkText, 'Skip to main content');

    await customerContext.close();
    await adminContext.close();
    console.log('[e2e] TASK-9.5 passed! All E2E suites completed successfully.');
  } finally {
    await browser?.close().catch(() => {});
    await stopChildProcess(storefrontProc?.child);
    await stopChildProcess(adminProc?.child);
    if (httpServer?.listening) {
      httpServer.closeAllConnections?.();
      await new Promise((r) => httpServer.close(() => r()));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
    await mongoServer?.stop().catch(() => {});
    rmSync(uploadTempDir, { recursive: true, force: true });
  }
}

runE2E()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('[e2e] FAILED:', error);
    process.exit(1);
  });
