import { expect, test, waitForClicks } from './fixtures.js';

// 마이크 대신 원하는 높이의 소리를 넣는다. window.mic로 소리와 마이크 상태를 다룬다.
async function useMicrophone(page, frequency) {
  await page.evaluate((hz) => {
    const mic = { requests: [], tracks: [], frequency: hz };
    window.mic = mic;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      mic.requests.push(constraints);
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      mic.level = new GainNode(context, { gain: 0.2 });
      mic.oscillator = new OscillatorNode(context, { type: 'sawtooth', frequency: mic.frequency });
      mic.oscillator.connect(mic.level).connect(output);
      mic.oscillator.start();
      mic.tracks.push(...output.stream.getTracks());
      return output.stream;
    };
  }, frequency);
}

const needle = async (page) => Number((await page.getAttribute('#needle', 'transform')).match(/rotate\((\S+)/)[1]);
const live = (page) => page.evaluate(() => window.mic.tracks.filter((track) => track.readyState === 'live').length);

test('음이름, 옥타브, 주파수를 보여 주고 바늘이 벗어난 만큼 기운다', async ({ page }) => {
  await useMicrophone(page, 442);
  expect(await needle(page)).toBeLessThan(-50);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');
  await expect(page.locator('#frequency')).toHaveText('442.0 Hz');
  await expect(page.locator('#deviation')).toHaveText('높습니다');
  await expect(page.locator('#cents')).toHaveText('8센트');
  await expect.poll(() => needle(page)).toBeCloseTo((7.85 / 50) * 45, 0);

  await page.evaluate(() => { window.mic.oscillator.frequency.value = 61.735; });
  await expect(page.locator('#note')).toHaveText('B1');
  await expect(page.locator('#deviation')).toHaveText('맞습니다');

  await page.evaluate(() => { window.mic.oscillator.frequency.value = 277.18; });
  await expect(page.locator('#note')).toHaveText('C♯4');
  await expect(page.locator('#note-flat')).toHaveText('D♭4');
});

test('LED 글자는 맞으면 초록색, 어긋나면 주황색, 소리가 없으면 상아색이다', async ({ page }) => {
  const led = page.locator('#led');
  await expect(led).toBeEmpty();
  await useMicrophone(page, 440);
  await page.click('#tuner-toggle');
  await expect(led).toHaveCSS('color', 'rgb(69, 224, 111)');
  await expect(led).toContainText('센트 맞습니다');

  await page.evaluate(() => { window.mic.oscillator.frequency.value = 435; });
  await expect(led).toHaveCSS('color', 'rgb(255, 154, 46)');
  await expect(led).toContainText('센트 낮습니다');
  await expect(page.locator('#cents')).toHaveText('20센트');

  await page.evaluate(() => { window.mic.level.gain.value = 0; });
  await expect(led).toHaveCSS('color', 'rgb(232, 217, 176)');
  await expect(led).toHaveText('소리를 들려주세요');
});

test('기준음은 430~450Hz에서 고르고, 바로 적용되고, 다시 열어도 남는다', async ({ page }) => {
  const a4 = page.locator('#a4');
  await expect(a4).toHaveValue('440');
  const values = await a4.locator('option').evaluateAll((options) => options.map((option) => Number(option.value)));
  expect(values).toEqual(Array.from({ length: 21 }, (_, i) => 430 + i));

  await useMicrophone(page, 442);
  await page.click('#tuner-toggle');
  await expect(page.locator('#deviation')).toHaveText('높습니다');
  await a4.selectOption('442');
  await expect(page.locator('#deviation')).toHaveText('맞습니다');
  await expect(page.locator('#frequency')).toHaveText('442.0 Hz');
  await page.reload();
  await expect(a4).toHaveValue('442');
});

test('켤 때만 마이크를 열고, 끄면 놓는다', async ({ page }) => {
  await useMicrophone(page, 440);
  await page.click('#play');
  await waitForClicks(page, 1);
  expect(await page.evaluate(() => window.mic.requests)).toEqual([]);

  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');
  const [{ audio }] = await page.evaluate(() => window.mic.requests);
  expect(audio).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  expect(await live(page)).toBe(1);

  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 켜기');
  await expect(page.locator('#note')).toHaveText('');
  expect(await live(page)).toBe(0);
  await expect.poll(() => needle(page)).toBeLessThan(-50);
  await expect(page.locator('#play')).toHaveText('일시정지');
});

test('화면을 벗어나면 마이크를 놓는다', async ({ page }) => {
  await useMicrophone(page, 440);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await live(page)).toBe(0);
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 켜기');
});

test('권한을 묻는 동안 끄면, 나중에 허용되어도 마이크를 놓는다', async ({ page }) => {
  await useMicrophone(page, 440);
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((resolve) => { window.mic.allow = resolve; });
      return open(constraints);
    };
  });
  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 끄기');
  await page.click('#tuner-toggle');
  await page.evaluate(() => window.mic.allow());
  await expect.poll(() => page.evaluate(() => window.mic.tracks.length)).toBe(1);
  await expect.poll(() => live(page)).toBe(0);
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 켜기');
});

test('소리가 끊기면 잠시 뒤 바늘이 쉬는 자리로 돌아간다', async ({ page }) => {
  await useMicrophone(page, 440);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');
  await page.evaluate(() => { window.mic.level.gain.value = 0; });
  await expect(page.locator('#deviation')).toHaveText('소리를 들려주세요');
  await expect.poll(() => needle(page)).toBeLessThan(-50);
});

test('마이크를 거부하면 이유를 알려 주고 다시 켤 수 있다', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); };
  });
  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-error')).toContainText('마이크를 허용');
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 켜기');
  await useMicrophone(page, 440);
  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-error')).toBeHidden();
  await expect(page.locator('#note')).toHaveText('A4');
});
