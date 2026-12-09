import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const REAL_EARBUDS_PHOTO =
  'C:/Users/RISHIK KANDURI/.gemini/antigravity/brain/2af8d985-ed87-49d9-a917-77344a014893/smoke_earbuds_1796797100615.jpg';

const REAL_BOTTLE_PHOTO =
  'C:/Users/RISHIK KANDURI/.gemini/antigravity/brain/2af8d985-ed87-49d9-a917-77344a014893/cobalt_blue_water_bottle_1796804161614.jpg';

const SCREENSHOT_DIR =
  'C:/Users/RISHIK KANDURI/.gemini/antigravity/brain/2af8d985-ed87-49d9-a917-77344a014893/scratch/two-portal-screenshots';

const VIEWPORTS = [
  { name: 'small-mobile', width: 320, height: 720 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
];

test.describe('Drishti Two-Portal Cross-Tab E2E & Accessibility Verification', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('Landing, Owner (/owner), and Finder (/finder) pass WCAG 2.2 AA, security headers, 5 viewports, keyboard nav, zero overflow, and zero console errors', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const firstResponse = await page.goto('/');
    expect(firstResponse).not.toBeNull();
    const secHeaders = firstResponse!.headers();
    expect(secHeaders['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(secHeaders['x-content-type-options']).toBe('nosniff');
    expect(secHeaders['x-frame-options']).toBe('DENY');
    expect(secHeaders['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(secHeaders['permissions-policy']).toContain('camera=(self)');

    // Keyboard-only focus check: Tab reaches skip-link cleanly
    await page.keyboard.press('Tab');
    const focusedText = await page.evaluate(() => document.activeElement?.textContent ?? '');
    expect(focusedText.toLowerCase()).toContain('skip to portal selection');

    for (const url of ['/', '/owner?autologin=user1', '/finder?autologin=user2', '/analysis']) {
      await page.goto(url);
      await expect(page.locator('h1')).toBeVisible();
      await page.setViewportSize({ width: 1366, height: 768 });
      if (url === '/') {
        await page.waitForTimeout(550);
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations, `Axe violations on ${url}`).toEqual([]);
    }

    // Verify clicking Login & Choose Portal reveals Portal Selection cleanly and passes WCAG 2.2 AA
    await page.goto('/');
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.getByRole('button', { name: /Login & Choose Portal/i }).click();
    await expect(
      page.getByRole('heading', { name: /Which Portal Would You Like to Log In To/i })
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Portal Selection' })).toBeVisible();
    await page.waitForTimeout(550);
    const chooserAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(chooserAxe.violations, 'Axe violations on portal chooser').toEqual([]);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'landing-portal-chooser.png'),
      fullPage: true,
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const url of ['/', '/owner?autologin=user1', '/finder?autologin=user2', '/analysis']) {
        await page.goto(url);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 2
        );
        expect(overflow, `Overflow on ${url} at ${vp.name}`).toBe(false);
        if (url === '/' && (vp.name === 'mobile' || vp.name === 'desktop')) {
          await page.waitForTimeout(550);
          await expect(
            page.getByRole('button', { name: 'Open Drishti AI Chatbot' })
          ).toBeVisible();
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, `landing-${vp.name}.png`),
            fullPage: true,
          });
        }
      }
    }

    // Verify floating chatbot opens on /, passes WCAG 2.2 AA open, and responds via live Gemini /api/chat
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    // Intentionally bouncing launcher button via @keyframes chatbotBounce; force click bypasses stability wait
    await page.getByRole('button', { name: 'Open Drishti AI Chatbot' }).click({ force: true });
    await expect(page.getByRole('region', { name: 'Drishti AI Assistant Chat' })).toBeVisible();
    const openChatAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(openChatAxe.violations, 'Axe violations with Drishti AI Chatbot open').toEqual([]);

    await page.getByRole('button', { name: 'How do I find my lost item?' }).click();
    await expect(page.getByText('Thinking...')).toBeHidden({ timeout: 30_000 });
    await expect(
      page.getByRole('region', { name: 'Drishti AI Assistant Chat' }).locator('p')
    ).toHaveCount(4);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Negative checks: invalid image, denied camera/geolocation, and Gemini failure resilience', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      permissions: [], // No camera or geolocation permission granted
    });
    const page = await context.newPage();

    await page.goto('/owner?autologin=user1');

    // 1. Spoofed non-image file
    await page.setInputFiles('#lost-image-upload', {
      name: 'fake.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('Not an actual JPEG'),
    });
    await expect(
      page.getByRole('alert').filter({ hasText: /Unsupported or corrupted/i })
    ).toBeVisible();

    // 2. Camera fallback / denied handling
    await page.getByRole('button', { name: /Open Camera/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /camera|permission|unavailable/i })
    ).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /Close camera/i }).click();

    // 3. Simulated Gemini failure preserves inputs and surfaces retry
    await page.fill('#lost-item-name', 'Test Calculator');
    await page.selectOption('#lost-category', 'Electronics');
    await page.fill('#lost-color', 'Black');
    await page.fill('#lost-location', 'Engineering Lab');
    await page.fill('#lost-description', 'Black calculator left on desk.');

    await page.route('**/api/analyze-image', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: { code: 'AI_TIMEOUT', message: 'Simulated Gemini outage.' },
        }),
      });
    });

    if (fs.existsSync(REAL_EARBUDS_PHOTO)) {
      await page.setInputFiles('#lost-image-upload', REAL_EARBUDS_PHOTO);
      await expect(
        page.getByRole('alert').filter({ hasText: /Simulated Gemini outage/i }).first()
      ).toBeVisible();
      await expect(page.getByRole('button', { name: /Retry AI Analysis/i })).toBeVisible();
      await expect(page.locator('#lost-location')).toHaveValue('Engineering Lab');
    }

    await context.close();
  });

  test('Two-Portal Automatic AI Recovery: User 1 & User 2 independent tabs, live Gemini, instant cross-tab notification, dual confirmation & reload persistence', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const context = await browser.newContext();
    const ownerPage = await context.newPage();
    const finderPage = await context.newPage();

    // Reset DB cleanly before starting
    await ownerPage.goto('/');
    await ownerPage.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('DrishtiDB');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    });

    // Log into User 1 in Tab 1 via Login -> Portal Chooser -> Quick Sign In (User 1)
    await ownerPage.getByRole('button', { name: /Login & Choose Portal/i }).click();
    await ownerPage.getByRole('button', { name: /Quick Sign In \(User 1\)/i }).click();
    await ownerPage.waitForURL(/\/owner/);
    await expect(ownerPage.getByText(/Welcome User 1/i)).toBeVisible();

    // Log into User 2 in Tab 2 via Login -> Portal Chooser -> demo login form
    await finderPage.goto('/');
    await finderPage.getByRole('button', { name: /Login & Choose Portal/i }).click();
    await finderPage.getByRole('button', { name: /Report a Found Item/i }).click();
    await finderPage.waitForURL(/\/finder/);
    await expect(finderPage.getByText(/Welcome User 2/i)).toBeVisible();

    // Confirm both tabs retain independent SessionStorage sessions
    await expect(ownerPage.getByText(/Signed in \(Tab Session\): user1/i)).toBeVisible();
    await expect(finderPage.getByText(/Signed in \(Tab Session\): user2/i)).toBeVisible();

    // Step A: User 1 submits a lost item using LIVE Gemini Vision on a real photograph
    if (fs.existsSync(REAL_EARBUDS_PHOTO)) {
      await ownerPage.setInputFiles('#lost-image-upload', REAL_EARBUDS_PHOTO);
      await expect(ownerPage.getByText(/Gemini Vision Autofill/i)).toBeVisible();
      await expect(ownerPage.getByText(/Analyzing uploaded photograph/i)).toBeHidden({
        timeout: 60_000,
      });
      await expect(ownerPage.getByText(/Detected Item:/i)).toBeVisible();
    } else {
      await ownerPage.fill('#lost-item-name', 'Black Wireless Earbuds Case');
      await ownerPage.selectOption('#lost-category', 'Electronics Accessories');
      await ownerPage.fill('#lost-color', 'Black');
      await ownerPage.fill(
        '#lost-description',
        'Matte black wireless earbuds charging case with a scratch on the front right corner.'
      );
    }
    await ownerPage.fill('#lost-location', 'Campus Library 2nd Floor');
    await ownerPage.fill('#lost-private-info', 'Faint silver initials R.K. inside the lid.');
    await ownerPage.getByRole('button', { name: /Start AI Search/i }).click();

    await expect(ownerPage.getByText(/Searching for your item/i).first()).toBeVisible({
      timeout: 20_000,
    });
    await ownerPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'owner-searching.png'),
      fullPage: true,
    });

    // Step B: User 2 submits a compatible found item in Tab 2 (using real photo + live Gemini!)
    if (fs.existsSync(REAL_EARBUDS_PHOTO)) {
      await finderPage.setInputFiles('#found-image-upload', REAL_EARBUDS_PHOTO);
      await expect(finderPage.getByText(/Analyzing uploaded photograph/i)).toBeHidden({
        timeout: 60_000,
      });
    } else {
      await finderPage.fill('#found-item-name', 'Matte Black Earbud Charging Case');
      await finderPage.selectOption('#found-category', 'Electronics Accessories');
      await finderPage.fill('#found-color', 'Black');
      await finderPage.fill(
        '#found-description',
        'Found a matte black wireless earbuds charging case with a scuff mark on the front right corner.'
      );
    }
    await finderPage.fill('#found-location', 'Library Entrance');
    await finderPage.fill(
      '#found-private-evidence',
      'There are faint silver initials R.K. written inside the top lid.'
    );
    await finderPage.getByRole('button', { name: /Submit Found Item and Find Owner/i }).click();

    // Fresh AI Analysis & Live Location page opens automatically for User 2
    await finderPage.waitForURL(/\/analysis\?reportId=.*&from=finder/, { timeout: 60_000 });
    await expect(
      finderPage.getByRole('heading', { name: 'Drishti AI Detective' })
    ).toBeVisible();
    await expect(finderPage.getByText(/Same Product Match/i).first()).toBeVisible({
      timeout: 60_000,
    });
    await expect(finderPage.getByText('Submitted Photo (This Portal)').first()).toBeVisible();
    await expect(finderPage.getByText(/Compared Photo \(/i).first()).toBeVisible();
    await expect(
      finderPage.getByRole('heading', { name: /Live Location on Free OpenStreetMap/i })
    ).toBeVisible();

    // Send "Your item is caught" message directly to User 1
    await finderPage
      .getByRole('button', { name: /Send .*Your Item Is Caught.* Message to User 1/i })
      .click();
    await expect(finderPage.getByText(/Message delivered!/i)).toBeVisible();

    await finderPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'finder-fresh-analysis-page.png'),
      fullPage: true,
    });

    // Return to User 2 Finder Portal so claim review is ready
    await finderPage
      .getByRole('button', { name: /Back to User 2 \(Finder\) Portal/i })
      .click();
    await finderPage.waitForURL(/\/finder/);

    // Step C: Return to Tab 1 (User 1) WITHOUT refreshing — match & caught-item message appear automatically!
    await expect(ownerPage.getByText(/Same Product Match!/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(ownerPage.getByText(/Your item is caught \/ found!/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await ownerPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'owner-instant-match.png'),
      fullPage: true,
    });

    // Step D: User 1 initiates ownership verification -> live Gemini questions
    await ownerPage.getByRole('button', { name: /This May Be My Item/i }).click();
    await expect(ownerPage.locator('input[id^="owner-q-"]').first()).toBeVisible({
      timeout: 45_000,
    });
    const qLabels = await ownerPage.locator('label[for^="owner-q-"]').allTextContents();
    for (const q of qLabels) {
      expect(q.toLowerCase()).not.toContain('r.k.');
    }

    const qInputs = ownerPage.locator('input[id^="owner-q-"]');
    const qCount = await qInputs.count();
    for (let i = 0; i < qCount; i++) {
      await qInputs.nth(i).fill('Inside the lid there are faint silver initials R.K.');
    }
    await ownerPage.getByRole('button', { name: /Submit Verification Answers/i }).click();
    await expect(ownerPage.getByText(/Gemini Evidence Assessment:/i)).toBeVisible({
      timeout: 45_000,
    });

    // Step E: User 2 sees the claim WITHOUT refreshing, accepts it, gets handover code, confirms handover
    await expect(finderPage.getByText(/Claim Under Review/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await finderPage.fill('input[id^="finder-reason-"]', 'Claimant confirmed initials R.K.');
    await finderPage
      .getByRole('button', { name: /Accept Claim & Generate Handover Code/i })
      .click();

    await expect(finderPage.getByText(/Handover Code:/i)).toBeVisible({
      timeout: 15_000,
    });
    const codeText = await finderPage.getByText(/Handover Code:/i).innerText();
    const handoverCode = codeText.replace(/.*Handover Code:\s*/i, '').trim();
    expect(handoverCode).toMatch(/^[A-Z2-9]{6}$/);

    await finderPage.fill('input[id^="finder-code-"]', handoverCode);
    await finderPage.getByRole('button', { name: /Confirm Item Handed Over/i }).click();
    await expect(finderPage.getByText(/Awaiting Confirmation/i).first()).toBeVisible();

    // Step F: User 1 receives handover code without refresh & confirms receipt -> BOTH tabs Recovered!
    await expect(ownerPage.getByText(/Safe Handover Details/i)).toBeVisible({
      timeout: 15_000,
    });
    await ownerPage.fill('input[id^="owner-code-"]', handoverCode);
    await ownerPage.getByRole('button', { name: /Confirm Item Received/i }).click();

    await expect(ownerPage.getByText('Recovered').first()).toBeVisible({ timeout: 15_000 });
    await expect(finderPage.getByText('Recovered').first()).toBeVisible({ timeout: 15_000 });

    await ownerPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'owner-recovered.png'),
      fullPage: true,
    });

    // Step G: Refresh both portals and confirm persistence
    await ownerPage.reload();
    await finderPage.reload();
    await expect(ownerPage.getByText('Recovered').first()).toBeVisible();
    await expect(finderPage.getByText('Recovered').first()).toBeVisible();

    // Logout works cleanly
    await ownerPage.getByRole('button', { name: /Logout/i }).click();
    await ownerPage.waitForURL('/');

    await context.close();
  });

  test('Wrong Product Photo Comparison: User 1 Earbuds vs User 2 Blue Water Bottle clearly flagged Wrong / Different Product without false alert', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    const ownerPage = await context.newPage();
    const finderPage = await context.newPage();

    await ownerPage.goto('/');
    await ownerPage.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('DrishtiDB');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    });

    await ownerPage.goto('/owner?autologin=user1');
    await finderPage.goto('/finder?autologin=user2');

    // User 1 uploads Earbuds photo
    await ownerPage.setInputFiles('#lost-image-upload', REAL_EARBUDS_PHOTO);
    await expect(ownerPage.getByText(/Analyzing uploaded photograph/i)).toBeHidden({
      timeout: 60_000,
    });
    await ownerPage.fill('#lost-location', 'Campus Library');
    await ownerPage.getByRole('button', { name: /Start AI Search/i }).click();
    await expect(ownerPage.getByText(/Searching for your item/i).first()).toBeVisible();

    // User 2 uploads Blue Water Bottle photo (Wrong product!)
    await finderPage.setInputFiles('#found-image-upload', REAL_BOTTLE_PHOTO);
    await expect(finderPage.getByText(/Analyzing uploaded photograph/i)).toBeHidden({
      timeout: 60_000,
    });
    await finderPage.fill('#found-location', 'Student Cafeteria');
    await finderPage.fill(
      '#found-private-evidence',
      'Small dent on the base of the bottle.'
    );
    await finderPage.getByRole('button', { name: /Submit Found Item and Find Owner/i }).click();

    await finderPage.waitForURL(/\/analysis\?reportId=.*&from=finder/, { timeout: 30_000 });
    await expect(
      finderPage.getByText(/Product Comparison Verdict \(Same vs Wrong Product\)/i)
    ).toBeVisible({ timeout: 20_000 });
    await expect(finderPage.getByText(/Wrong \/ Different Product/i).first()).toBeVisible();
    await expect(finderPage.getByText('Submitted Photo (This Portal)').first()).toBeVisible();
    await expect(finderPage.getByText(/Compared Photo \(/i).first()).toBeVisible();
    await finderPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'finder-wrong-product-verdict.png'),
      fullPage: true,
    });

    // User 1 must NOT receive a false match notification
    await expect(
      ownerPage.getByText(/Searching for your item — no compatible found report has matched yet/i)
    ).toBeVisible();
    await expect(ownerPage.getByText(/Same Product Match!/i)).toHaveCount(0);

    await context.close();
  });
});
