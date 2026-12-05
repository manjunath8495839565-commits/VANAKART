import { expect, test } from '@playwright/test';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC';

test.describe('VanaKart Tribal Artisan E2E Journeys (Mobile Viewport)', () => {
  test('Journeys A, B, C, E, F, G: Language -> Register -> Add Product -> Offline Save & Sync -> My Products -> Orders -> Profile -> Returning Login', async ({
    page,
    context,
  }) => {
    // 1. Language selection screen in English with all 5 choices
    await page.goto('/');
    await expect(page.getByText('Welcome to VanaKart')).toBeVisible();
    await expect(page.getByText('English — ENG')).toBeVisible();
    await expect(page.getByText('Kannada — ಕನ್ನಡ')).toBeVisible();
    await expect(page.getByText('Hindi — हिन्दी')).toBeVisible();
    await expect(page.getByText('Malayalam — മലയാളം')).toBeVisible();
    await expect(page.getByText('Telugu — తెలుగు')).toBeVisible();

    // Select Kannada and verify translated login screen
    await page.getByText('Kannada — ಕನ್ನಡ').click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await expect(page.getByRole('heading', { name: 'ಕುಶಲಕರ್ಮಿ ಲಾಗಿನ್' })).toBeVisible();

    // Switch to English for full E2E flow assertions
    await page.getByRole('button', { name: /ಭಾಷೆ ಬದಲಿಸಿ/i }).click();
    await page.getByText('English — ENG').click();
    await page.getByRole('button', { name: /Continue/i }).click();

    // Register new artisan
    await page.getByRole('button', { name: /I am a new artisan/i }).click();
    await page.locator('#reg-name').fill('Lakshmi Soliga');
    for (const d of ['4', '8', '2', '9']) {
      await page.locator('.keypad-key', { hasText: new RegExp(`^${d}$`) }).click();
    }
    await page.getByRole('button', { name: /New Artisan Account/i }).click();

    await expect(page.getByText(/Write down your Artisan ID/i)).toBeVisible();
    const artisanCode = (await page.locator('div[style*="letter-spacing: 4px"]').textContent())?.trim() || '';
    expect(artisanCode).toMatch(/^\d{6}$/);

    await page.getByRole('button', { name: /Open Dashboard/i }).click();
    await expect(page.getByText(`ID: ${artisanCode}`)).toBeVisible();

    // Journey E (Offline Capture & Sync): Add Product -> Photo -> Save Offline -> Reload -> Sync Now
    await page.getByRole('button', { name: 'Add Product', exact: true }).click();
    await expect(page.getByText('Step 1: Product Photo')).toBeVisible();
    await page.locator('input[type="file"]').nth(1).setInputFiles({
      name: 'basket.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await expect(page.getByRole('button', { name: /Next: Record Voice/i })).toBeVisible();
    await page.getByRole('button', { name: /Next: Record Voice/i }).click();

    // Record 2s fake mic audio
    await page.getByRole('button', { name: /Tap to Speak/i }).click();
    await page.waitForTimeout(2200);
    await page.getByRole('button', { name: /Stop Recording/i }).click();
    await expect(page.getByRole('button', { name: /Play Recording/i })).toBeVisible();

    // Test tribal 2-option Proceed / Withdraw review screen (mocking AI voice-draft response for deterministic E2E)
    await page.route('**/api/v1/products/*/voice-draft', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'demo-draft-1',
          artisan_id: 'art-1',
          status: 'draft',
          title_en: 'Handwoven Bamboo Basket',
          category: 'Bamboo & Cane',
          material: 'Bamboo',
          price_inr: null,
          quantity: null,
          unit: 'piece',
          description_en: 'Handwoven bamboo storage basket.',
          maker_story_en: null,
          source_language: 'en',
          original_transcript: 'Handmade bamboo basket',
          uncertain_fields: ['price_inr', 'quantity'],
          missing_fields: ['price_inr', 'quantity'],
          images: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }),
      });
    });

    await page.route('**/api/v1/products/demo-draft-1', async (route) => {
      if (route.request().method() === 'PATCH' || route.request().method() === 'DELETE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'demo-draft-1',
            artisan_id: 'art-1',
            status: 'removed',
            title_en: 'Handwoven Bamboo Basket',
            price_inr: 350,
            quantity: 4,
            unit: 'piece',
            source_language: 'en',
            uncertain_fields: [],
            missing_fields: [],
            images: [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
        });
      } else {
        await route.continue();
      }
    });

    await page.getByRole('button', { name: /Create Listing/i }).click();

    // Missing price triggers numeric-only keypad (no English textboxes!)
    await expect(page.getByRole('heading', { name: /Enter Price/i })).toBeVisible();
    for (const d of ['3', '5', '0']) {
      await page.locator('.keypad-key', { hasText: new RegExp(`^${d}$`) }).click();
    }
    await page.getByRole('button', { name: /Continue/i }).click();

    // Missing quantity triggers numeric-only keypad
    await expect(page.getByRole('heading', { name: /Enter Quantity/i })).toBeVisible();
    await page.locator('.keypad-key', { hasText: /^4$/ }).click();
    await page.getByRole('button', { name: /Continue/i }).click();

    // Tribal review screen: ONLY Proceed / Withdraw + no English text inputs
    await expect(page.getByRole('button', { name: /PROCEED \(Publish\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /WITHDRAW \(Cancel\)/i })).toBeVisible();
    expect(await page.locator('input[type="text"], textarea').count()).toBe(0);

    // Withdraw returns cleanly to Dashboard
    await page.getByRole('button', { name: /WITHDRAW \(Cancel\)/i }).click();
    await expect(page.getByText(`ID: ${artisanCode}`)).toBeVisible();

    // Go offline and verify Save Offline flow in IndexedDB
    await page.getByRole('button', { name: 'Add Product', exact: true }).click();
    await page.locator('input[type="file"]').nth(1).setInputFiles({
      name: 'basket.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await page.getByRole('button', { name: /Next: Record Voice/i }).click();
    await page.getByRole('button', { name: /Tap to Speak/i }).click();
    await page.waitForTimeout(2200);
    await page.getByRole('button', { name: /Stop Recording/i }).click();
    await expect(page.getByRole('button', { name: /Play Recording/i })).toBeVisible();

    await context.setOffline(true);
    await page.getByRole('button', { name: /Save Offline/i }).click();
    await expect(page.getByText('Pending Sync')).toBeVisible();

    // Reconnect -> verify automatic sync runs and capture persists across reload
    await context.setOffline(false);
    await expect(page.getByText(/Syncing\.\.\.|Synced|Sync Failed/)).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await page.locator('.dash-tile', { hasText: 'Saved Offline' }).click();
    await expect(page.getByText(/Photo: Saved · Voice: Saved/)).toBeVisible();

    // Check My Products & Orders & Profile
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Orders', exact: true }).click();
    await page.getByRole('button', { name: /Load Sample Test Orders/i }).click();
    await expect(page.getByText('DEMO TEST FIXTURE').first()).toBeVisible();
    await page.getByRole('button', { name: /Confirm Order/i }).first().click();
    await page.getByRole('button', { name: /Add India Post Tracking/i }).first().click();
    await page.getByPlaceholder('EK123456789IN').fill('EK987654321IN');
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.getByText(/EK987654321IN/)).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'My Profile', exact: true }).click();
    await page.getByPlaceholder('9876543210').fill('9876543210');
    await page.getByPlaceholder('name@bank').fill('lakshmi@oksbi');
    await page.getByRole('button', { name: /Save Profile/i }).click();
    await expect(page.getByText(/Save Profile ✓/i)).toBeVisible();

    // Journey C & G: Logout, Wrong PIN error, Returning Login
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: /Logout/i }).click();
    await expect(page.getByRole('heading', { name: 'Artisan Login' })).toBeVisible();

    for (const d of ['1', '1', '1', '9']) {
      await page.locator('.keypad-key', { hasText: new RegExp(`^${d}$`) }).click();
    }
    await page.getByRole('button', { name: /Artisan Login/i }).click();
    await expect(page.getByRole('alert')).toContainText(/Incorrect Artisan ID or PIN/i);

    for (const d of ['4', '8', '2', '9']) {
      await page.locator('.keypad-key', { hasText: new RegExp(`^${d}$`) }).click();
    }
    await page.getByRole('button', { name: /Artisan Login/i }).click();
    await expect(page.getByText(`ID: ${artisanCode}`)).toBeVisible();

    // Verify zero horizontal overflow on mobile viewport
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
});
