import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => expect(errors).toEqual([]));

const title = (page: Page) => page.locator('#name');
// The frame on screen, without its outline, which gets thicker when it has the focus.
const frame = (page: Page) => page.locator('#frame').evaluate(el => {
  const svg = document.querySelector<SVGSVGElement>('#stage')!, k = svg.clientWidth / svg.viewBox.baseVal.width, at = svg.getBoundingClientRect();
  const v = (name: string) => +el.getAttribute(name)! * k;
  return { x: at.x + v('x'), y: at.y + v('y'), width: v('width'), height: v('height') };
});
async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
}

test('frame, check, see one way, and get your own frame back', async ({ page }) => {
  await page.goto('/');
  await expect(title(page)).toHaveText('Make a three-quarter portrait');
  await expect(page.locator('.zone, .fault')).toHaveCount(0);   // nothing is given away before the check

  const before = await frame(page);
  await drag(page, [before.x + 200, before.y + 200], [before.x + 240, before.y + 220]);
  const mine = await frame(page);
  expect(mine.x - before.x).toBeCloseTo(40, 0);
  expect(mine.y - before.y).toBeCloseTo(20, 0);

  await page.getByRole('button', { name: 'Check my frame' }).click();
  await expect(page.locator('#advice')).toBeVisible();
  await page.getByRole('button', { name: 'Show me one way' }).click();
  await expect(title(page)).toHaveText('One way to make a three-quarter portrait');
  await page.getByRole('button', { name: 'Let me try' }).click();
  expect((await frame(page)).x).toBeCloseTo(mine.x, 0);
});

test('dragging a side resizes the frame, keeps its shape and refreshes the tip', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Check my frame' }).click();
  const tip = await page.locator('#advice h3').textContent(), a = await frame(page);
  await drag(page, [a.x + a.width / 2, a.y + a.height], [a.x + a.width / 2, a.y + a.height - 120]);
  const b = await frame(page);
  expect(b.height).toBeLessThan(a.height - 100);
  expect(b.width / b.height).toBeCloseTo(1.5, 1);
  expect(b.y).toBeCloseTo(a.y, 0);
  await expect(page.locator('#advice h3')).not.toHaveText(tip!);
});

test('every framing says what it shows, and no step needs scrolling', async ({ page }) => {
  await page.goto('/');
  const choices = page.locator('#scale button');
  await expect(choices).toHaveCount(7);
  await expect(choices.nth(2)).toContainText('Head to mid-thigh');
  const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (const shape of ['Landscape', 'Portrait']) {
    await page.getByRole('button', { name: shape, exact: true }).click();
    for (let i = 0; i < 7; i++) {
      await choices.nth(i).click();
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.locator('#check').click();
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.locator('#show').click();
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.locator('#again').click();
    }
  }
});

test('a compromise in the suggestion is said', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Portrait', exact: true }).click();
  await page.locator('#scale button').first().click();
  await page.locator('#check').click();
  await page.locator('#show').click();
  await expect(page.locator('#why')).toContainText('A compromise in this picture: Better not to cut: bench.');
});

test('your own photo starts with placing the points', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file').setInputFiles('pictures/man-promenade-close.jpg');
  await expect(page.getByText('Place the points on the person')).toBeVisible();
  const eyes = page.locator('[data-point=eyes]'), a = (await eyes.boundingBox())!;
  await drag(page, [a.x + 8, a.y + 8], [a.x + 58, a.y + 8]);
  expect((await eyes.boundingBox())!.x - a.x).toBeCloseTo(50, 0);
  await page.getByRole('button', { name: 'Done, start framing' }).click();
  await page.locator('#check').click();
  await expect(title(page)).not.toBeEmpty();
});

test('the built page works as one file, without a server', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => { if (!/^(data|blob):/.test(r.url())) requests.push(r.url()); });
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await page.locator('#check').click();
  await expect(page.locator('#advice')).toBeVisible();
  expect(requests).toHaveLength(1);
});
