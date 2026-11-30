import { expect, test } from '@playwright/test';
import { addByTap, createGarden, tapCanvas } from './helpers';

test('garden walk shows a recommended combination that can be varied', async ({ page, isMobile }) => {
  await createGarden(page);
  await page.getByTestId('walk-button').click();
  await tapCanvas(page, 0.45, 0.3, isMobile);
  if (isMobile && (await page.getByTestId('sheet-toggle').getAttribute('aria-expanded')) !== 'true') await page.getByTestId('sheet-toggle').click();
  const rec = page.getByTestId('walk-panel').getByTestId('recommended');
  await expect(rec.locator('.plant-row')).toHaveCount(6, { timeout: 20_000 });
  await expect(rec.getByTestId('rec-summary')).toContainText('native');
  await expect(rec).toContainText('Structure');
  await expect(rec).toContainText('Bulb');

  const first = await rec.locator('.plant-row').first().getAttribute('data-testid');
  await rec.getByTestId('rec-another').click();
  await expect.poll(() => rec.locator('.plant-row').first().getAttribute('data-testid')).not.toBe(first);

  await rec.getByTestId('rec-edible').click();
  await expect(rec.locator('.plant-row')).toHaveCount(5);
});

test('a vegetable bed recommends a companion-planted vegetable combination', async ({ page, isMobile }) => {
  await createGarden(page);
  await addByTap(page, 'vegetableBed', 0.5, 0.35, isMobile);
  if (isMobile) await page.getByTestId('sheet-toggle').click();
  await page.getByTestId('tab-details').click();
  await page.getByTestId('bed-own-soil').check();
  await page.getByTestId('bed-improved').click();
  await page.getByTestId('tab-plants').click();
  const rec = page.getByTestId('recommended');
  await expect(rec.getByTestId('rec-edible')).toHaveAttribute('aria-checked', 'true');
  await expect(rec.getByTestId('rec-summary')).toContainText('good companion pair', { timeout: 20_000 });
  await expect(rec).toContainText('Good neighbours:');
});
