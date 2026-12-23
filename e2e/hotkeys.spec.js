import { clicks, expect, meter, test, waitForClicks } from './fixtures.js';

test('위 화살표는 빠르게, 아래 화살표는 느리게', async ({ page }) => {
  const bpm = page.locator('#bpm');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(bpm).toHaveValue('94');
  await page.keyboard.press('ArrowDown');
  await expect(bpm).toHaveValue('93');
});

test('화살표를 누르고 있으면 계속 바뀐다', async ({ page }) => {
  for (let i = 0; i < 10; i++) await page.keyboard.down('ArrowUp');
  await page.keyboard.up('ArrowUp');
  await expect(page.locator('#bpm')).toHaveValue('102');
});

test('화살표로 30~250을 벗어나지 않는다', async ({ page }) => {
  await page.fill('#bpm', '250');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#bpm')).toHaveValue('250');
  await page.fill('#bpm', '30');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#bpm')).toHaveValue('30');
});

for (const [name, focus] of [
  ['볼륨', (page) => page.focus('#volume')],
  ['박자', (page) => meter(page, '4/4').focus()],
  ['BPM 숫자 칸', (page) => page.focus('#bpm')],
  ['BPM 슬라이더', (page) => page.focus('#bpm-slider')],
]) {
  test(`${name}에 포커스가 있어도 위 화살표는 BPM만 올린다`, async ({ page }) => {
    await focus(page);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#bpm')).toHaveValue('93');
    await expect(page.locator('#volume')).toHaveValue('80');
    await expect(meter(page, '4/4')).toBeChecked();
  });
}

test('좌우 화살표는 볼륨을 움직인다', async ({ page }) => {
  await page.focus('#volume');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#volume')).toHaveValue('79');
  await expect(page.locator('#bpm')).toHaveValue('92');
});

test('재생 중에도 화살표로 빠르기가 바뀐다', async ({ page }) => {
  await page.fill('#bpm', '120');
  await page.click('#play');
  await waitForClicks(page, 1);
  for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowUp');
  const { length } = await clicks(page);
  const list = await waitForClicks(page, length + 4);
  expect(list.at(-1).time - list.at(-2).time).toBeCloseTo(60 / 200, 5);
});

test('스페이스는 시작·일시정지·이어서, Esc는 정지', async ({ page }) => {
  const play = page.locator('#play');
  await page.keyboard.press('Space');
  await expect(play).toHaveText('일시정지');
  await page.keyboard.press('Space');
  await expect(play).toHaveText('이어서');
  await page.keyboard.press('Space');
  await expect(play).toHaveText('일시정지');
  await page.keyboard.press('Escape');
  await expect(play).toHaveText('시작');
});

test('T 키로 탭 템포를 잰다', async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('t');
    await page.waitForTimeout(400);
  }
  const bpm = Number(await page.inputValue('#bpm'));
  expect(bpm).toBeGreaterThan(110);
  expect(bpm).toBeLessThanOrEqual(151);
});
