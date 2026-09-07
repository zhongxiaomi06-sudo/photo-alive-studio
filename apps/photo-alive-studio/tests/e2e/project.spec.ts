import { expect, test } from '@playwright/test';
import { expectHealthyEntrance, setDeterministicLocale, watchPageFailures } from '../../../../tests/e2e/support';

test.beforeEach(async ({ page }) => setDeterministicLocale(page));

test('opens with the current local photo actions', async ({ page }) => {
  const failures = watchPageFailures(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Add a photo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enhance this photo' })).toBeVisible();
  await expect(page.getByText('Let your photo come alive.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mute photo score' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/[\u3400-\u9fff]/);
  await expectHealthyEntrance(page, failures);
});
