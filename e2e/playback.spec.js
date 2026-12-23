import { clicks, expect, intervals, meter, pattern, test, waitForClicks } from './fixtures.js';

test('간격이 밀리지 않고, 화면이 잠깐 멈춰도 유지된다', async ({ page }) => {
  await meter(page, '6/8').check();
  await page.fill('#bpm', '120');
  await page.click('#play');
  await waitForClicks(page, 6);
  await page.evaluate(() => {
    const end = performance.now() + 60;
    while (performance.now() < end);
  });
  const list = await waitForClicks(page, 36);
  for (const interval of intervals(list)) expect(interval).toBeCloseTo(1 / 6, 6);
});

for (const [id, bar] of [['4/4', 'Abbb'], ['3/4', 'Abb'], ['2/2', 'Ab'], ['6/8', 'Assbss']]) {
  test(`${id}의 강약은 ${bar}`, async ({ page }) => {
    await meter(page, id).check();
    await page.fill('#bpm', '240');
    await page.click('#play');
    const list = await waitForClicks(page, bar.length * 2);
    expect(pattern(list.slice(0, bar.length * 2))).toBe(bar + bar);
  });
}

test('박 표시와 마디 수가 소리와 함께 움직인다', async ({ page }) => {
  await page.fill('#bpm', '120');
  await page.click('#play');
  await expect(page.locator('#beats li.on')).toHaveText('1');
  await expect(page.locator('#bars')).toHaveText('0');
  await expect(page.locator('#beats li.on')).toHaveText('4');
  await expect(page.locator('#bars')).toHaveText('1');
  await expect(page.locator('#beats li.on')).toHaveText('1');
});

test('일시정지하면 조용하고, 이어서 하면 다음 박부터 울린다', async ({ page }) => {
  await page.fill('#bpm', '200');
  await page.click('#play');
  await waitForClicks(page, 6);
  await page.click('#play');
  await expect(page.locator('#play')).toHaveText('이어서');
  const { length } = await clicks(page);
  const bars = await page.textContent('#bars');
  await page.waitForTimeout(700);
  expect(await clicks(page)).toHaveLength(length);
  await expect(page.locator('#bars')).toHaveText(bars);

  await page.click('#play');
  const list = await waitForClicks(page, length + 5);
  expect(pattern(list)).toBe('Abbb'.repeat(list.length).slice(0, list.length));
});

test('정지하면 마디 수가 0이 되고 첫 박부터 다시 시작한다', async ({ page }) => {
  await page.fill('#bpm', '250');
  await page.click('#play');
  await expect(page.locator('#bars')).toHaveText('1');
  await page.click('#stop');
  await expect(page.locator('#bars')).toHaveText('0');
  await expect(page.locator('#beats li.on')).toHaveCount(0);
  await expect(page.locator('#stop')).toBeDisabled();

  const { length } = await clicks(page);
  await page.click('#play');
  const list = await waitForClicks(page, length + 1);
  expect(pattern([list[length]])).toBe('A');
});

test('느린 템포에서 빠르게 바꾸면 기다리지 않고 바로 적용된다', async ({ page }) => {
  await page.fill('#bpm', '30');
  await page.click('#play');
  await waitForClicks(page, 1);
  await page.fill('#bpm', '240');
  const list = await waitForClicks(page, 4);
  expect(intervals(list)[0]).toBeLessThan(1.5);
  expect(intervals(list)[2]).toBeCloseTo(0.25, 5);
});

test('재생 중에 박자를 바꾸면 새 박자의 첫 박부터 이어진다', async ({ page }) => {
  await page.fill('#bpm', '240');
  await page.click('#play');
  await waitForClicks(page, 2);
  await meter(page, '3/4').check();
  const { length } = await clicks(page);
  const list = await waitForClicks(page, length + 7);
  expect(pattern(list.slice(length))).toMatch(/^b?AbbAbb/);
});
