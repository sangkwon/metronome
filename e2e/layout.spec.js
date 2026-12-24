import { expect, test } from './fixtures.js';

const box = (page, selector) => page.locator(selector).boundingBox();

for (const [width, height] of [[1280, 720], [1440, 790], [1920, 950], [2560, 1300]]) {
  test(`데스크탑 ${width}×${height}: 메트로놈, 조작부, 튜너가 같은 높이로 한 화면에 놓인다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    const [stand, controls, tuner] = await Promise.all(['.stand', '.controls', '.tuner'].map((s) => box(page, s)));

    expect(stand.x + stand.width).toBeLessThan(controls.x);
    expect(controls.x + controls.width).toBeLessThan(tuner.x);
    for (const other of [controls, tuner]) {
      expect(other.y).toBeCloseTo(stand.y, 0);
      expect(other.height).toBeCloseTo(stand.height, 0);
    }
    expect(stand.x).toBeCloseTo(width - tuner.x - tuner.width, 0);

    const size = await page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return { scrollWidth, scrollHeight };
    });
    expect(size).toEqual({ scrollWidth: width, scrollHeight: height });
  });
}

test('폭이 좁은 창에서는 튜너가 아래로 내려간다', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('./');
  const controls = await box(page, '.controls');
  const tuner = await box(page, '.tuner');
  expect(tuner.y).toBeGreaterThan(controls.y + controls.height);
  expect(tuner.y + tuner.height).toBeLessThanOrEqual(800);
});
