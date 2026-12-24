import { clicks, expect, test, waitForClicks } from './fixtures.js';

const LANGUAGES = { ko: ['메트로놈', '시작'], en: ['Metronome', 'Start'], ja: ['メトロノーム', 'スタート'] };

for (const [locale, code] of [['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'ja'], ['fr-FR', 'en']]) {
  test.describe(locale, () => {
    test.use({ locale });
    test(`${locale} 브라우저에서는 ${code}로 열린다`, async ({ page }) => {
      const [title, start] = LANGUAGES[code];
      await expect(page).toHaveTitle(title);
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.locator('#play')).toHaveText(start);
      await expect(page.locator('#language')).toHaveValue(code);
    });
  });
}

test('고른 언어로 바로 바뀌고 다시 열어도 남는다', async ({ page }) => {
  await page.selectOption('#language', 'en');
  await expect(page.locator('#play')).toHaveText('Start');
  await expect(page.getByRole('radio', { name: '6/8 time' })).toBeVisible();
  await expect(page.locator('#note-name')).toHaveText('Quarter note');
  await expect(page.locator('#mark')).toHaveValue('Andante');
  await page.reload();
  await expect(page.locator('#play')).toHaveText('Start');
  await page.selectOption('#language', 'ja');
  await expect(page.getByRole('radio', { name: '8分の6拍子' })).toBeVisible();
  await expect(page.locator('#mark option:checked')).toHaveText('Andante アンダンテ');
});

test('재생 중에 언어를 바꿔도 소리가 끊기지 않는다', async ({ page }) => {
  await page.fill('#bpm', '240');
  await page.click('#play');
  await waitForClicks(page, 2);
  await page.selectOption('#language', 'en');
  await expect(page.locator('#play')).toHaveText('Pause');
  const { length } = await clicks(page);
  const list = await waitForClicks(page, length + 4);
  expect(list.at(-1).time - list.at(-2).time).toBeCloseTo(0.25, 5);
});

test('떠 있는 오류 안내도 고른 언어로 바뀐다', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); };
  });
  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-error')).toContainText('마이크를 허용');
  await page.selectOption('#language', 'en');
  await expect(page.locator('#tuner-error')).toContainText('microphone is blocked');
});

const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390], [1000, 800], [1280, 720], [1920, 950]];

for (const code of Object.keys(LANGUAGES)) {
  test(`${code}: 어느 화면에서도 글자가 넘치거나 언어 목록이 메트로놈과 겹치지 않는다`, async ({ page }) => {
    await page.selectOption('#language', code);
    await page.check('[name="meter"][value="6/8"]');
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      const problems = await page.evaluate(() => {
        const found = [];
        if (document.documentElement.scrollWidth > innerWidth) found.push('가로 스크롤');
        for (const element of document.querySelectorAll('button, .caption, h2, .tuner-head, .readout')) {
          if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') {
            found.push(`넘침: ${element.id || element.className}`);
          }
        }
        for (const line of document.querySelectorAll('.tap, .transport button, .tuner-toggle, .caption, h2')) {
          const range = document.createRange();
          range.selectNodeContents(line);
          if (range.getBoundingClientRect().height > 34 * (parseFloat(getComputedStyle(document.querySelector('.instrument')).zoom) || 1)) {
            found.push(`두 줄: ${line.textContent}`);
          }
        }
        // 추가 오른쪽 끝까지 흔들렸을 때
        const pendulum = document.getElementById('pendulum');
        pendulum.style.transform = 'rotate(21deg)';
        const rod = pendulum.querySelector('rect').getBoundingClientRect();
        const weight = document.getElementById('weight').getBoundingClientRect();
        const list = document.getElementById('language').getBoundingClientRect();
        for (const box of [rod, weight]) {
          if (box.right > list.left && box.top < list.bottom) found.push('언어 목록이 추와 겹침');
        }
        return found;
      });
      expect(problems, `${width}x${height}`).toEqual([]);
    }
  });
}
