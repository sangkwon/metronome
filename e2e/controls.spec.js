import { expect, meter, test } from './fixtures.js';

test('숫자를 직접 입력하면 슬라이더와 템포 기호가 따라온다', async ({ page }) => {
  await page.click('#bpm');
  await page.keyboard.type('120');
  await expect(page.locator('#bpm-slider')).toHaveValue('120');
  await expect(page.locator('#mark')).toHaveValue('Allegro');
});

test('범위를 벗어난 입력은 30~250으로 맞추고, 비우면 되돌린다', async ({ page }) => {
  const bpm = page.locator('#bpm');
  for (const [typed, result] of [['999', '250'], ['', '250'], ['5', '30']]) {
    await bpm.fill(typed);
    await bpm.press('Enter');
    await expect(bpm).toHaveValue(result);
  }
});

test('템포 기호, 슬라이더, 더하기·빼기 버튼으로 BPM을 바꾼다', async ({ page }) => {
  const bpm = page.locator('#bpm');
  await page.selectOption('#mark', 'Moderato');
  await expect(bpm).toHaveValue('112');
  await page.fill('#bpm-slider', '70');
  await expect(bpm).toHaveValue('70');
  await page.click('#faster');
  await expect(bpm).toHaveValue('71');
  await page.click('#slower');
  await expect(bpm).toHaveValue('70');
});

test('탭 버튼을 치는 속도로 BPM이 정해진다', async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await page.locator('#tap').click();
    await page.waitForTimeout(450);
  }
  const bpm = Number(await page.inputValue('#bpm'));
  expect(bpm).toBeGreaterThan(95);
  expect(bpm).toBeLessThanOrEqual(134);
});

test('박자에 따라 박 표시 개수와 기준 음표가 바뀐다', async ({ page }) => {
  for (const [id, beats, note] of [['3/4', 3, '4분음표'], ['2/2', 2, '2분음표'], ['6/8', 6, '점4분음표'], ['12/8', 12, '점4분음표']]) {
    await meter(page, id).check();
    await expect(page.locator('#beats li')).toHaveCount(beats);
    await expect(page.locator('#note-name')).toHaveText(note);
  }
});

test('설정은 다시 열어도 남아 있다', async ({ page }) => {
  await page.fill('#bpm', '77');
  await meter(page, '6/8').check();
  await page.fill('#volume', '30');
  await page.reload();
  await expect(page.locator('#bpm')).toHaveValue('77');
  await expect(meter(page, '6/8')).toBeChecked();
  await expect(page.locator('#volume')).toHaveValue('30');
});

for (const [width, height] of [[320, 568], [390, 664], [844, 390], [1280, 720]]) {
  test(`${width}x${height}에서 메트로놈과 시작 버튼이 한 화면에 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await meter(page, '12/8').check();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('.metronome')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#play')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#beats')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
