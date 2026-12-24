import { expect, test } from './fixtures.js';

const MIC = { deviceId: 'mic', label: 'MacBook Pro 마이크', channels: 1 };
const INTERFACE = { deviceId: 'usb', label: 'Scarlett 2i2 USB (1235:8210)', channels: 2 };
const NEXT = '입력 2 · Scarlett 2i2 USB';

// 장치마다 채널별로 다른 높이의 소리가 나오는 가짜 장치들. window.rig로 연결 상태를 바꾼다.
async function useDevices(page, { allowed = false } = {}) {
  await page.addInitScript(({ devices, allowed: granted }) => {
    const sounds = { mic: [440], usb: [0, 196] }; // 인터페이스 1번 입력은 비어 있다
    const rig = { devices, granted, requests: [], open: [] };
    window.rig = rig;
    const media = navigator.mediaDevices;
    media.enumerateDevices = async () => {
      const list = rig.devices.map(({ deviceId, label, channels }) => ({
        kind: 'audioinput',
        deviceId: rig.granted ? deviceId : '',
        label: rig.granted ? label : '',
        getCapabilities: () => (rig.granted ? { channelCount: { min: 1, max: channels } } : {}),
      }));
      return rig.granted ? [{ ...list[0], deviceId: 'default', label: `기본값 - ${list[0].label}` }, ...list] : list;
    };
    media.getUserMedia = async ({ audio }) => {
      rig.requests.push(audio);
      const id = audio.deviceId?.exact ?? rig.devices[0].deviceId;
      if (!rig.devices.some(({ deviceId }) => deviceId === id)) throw new DOMException('', 'OverconstrainedError');
      rig.granted = true;
      const context = new AudioContext();
      const output = new MediaStreamAudioDestinationNode(context, { channelCount: sounds[id].length });
      const merger = new ChannelMergerNode(context, { numberOfInputs: sounds[id].length });
      merger.connect(output);
      sounds[id].forEach((frequency, channel) => {
        if (!frequency) return;
        const level = new GainNode(context, { gain: 0.2 });
        const oscillator = new OscillatorNode(context, { type: 'sawtooth', frequency });
        oscillator.connect(level).connect(merger, 0, channel);
        oscillator.start();
      });
      const [track] = output.stream.getTracks();
      rig.open.push({ id, track });
      return output.stream;
    };
    rig.plug = (next) => {
      const gone = rig.devices.filter((device) => !next.some(({ deviceId }) => deviceId === device.deviceId));
      rig.devices = next;
      rig.open.filter(({ id, track }) => track.readyState === 'live' && gone.some(({ deviceId }) => deviceId === id))
        .forEach(({ track }) => {
          track.stop();
          track.dispatchEvent(new Event('ended'));
        });
      media.dispatchEvent(new Event('devicechange'));
    };
  }, { devices: [MIC, INTERFACE], allowed });
  await page.goto('./');
}

const select = (page) => page.locator('#tuner-input');
const options = (page) => select(page).locator('option');
const selected = (page) => select(page).locator('option:checked');
const live = (page) => page.evaluate(() => (
  window.rig.open.filter(({ track }) => track.readyState === 'live').map(({ id }) => id)
));
const plug = (page, devices) => page.evaluate((next) => window.rig.plug(next), devices);

test('마이크를 허용하면 장치와 채널이 목록에 나온다', async ({ page }) => {
  await useDevices(page);
  await expect(options(page)).toHaveText(['기본 입력', '튜너를 켜면 장치 목록이 나옵니다']);
  await page.click('#tuner-toggle');
  await expect(options(page)).toHaveText(['기본 입력', 'MacBook Pro 마이크', '입력 1 · Scarlett 2i2 USB', NEXT]);
  await expect(selected(page)).toHaveText('기본 입력');
});

test('켜진 채로 인터페이스 2번 입력으로 바꾸고, 다시 마이크로 돌아온다', async ({ page }) => {
  await useDevices(page);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');

  await select(page).selectOption(NEXT);
  await expect(page.locator('#note')).toHaveText('G3');
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 끄기');
  expect(await live(page)).toEqual(['usb']);

  await select(page).selectOption('입력 1 · Scarlett 2i2 USB');
  await expect(page.locator('#deviation')).toHaveText('소리를 들려주세요');
  await page.waitForTimeout(500);
  await expect(page.locator('#note')).toHaveText('');

  await select(page).selectOption('MacBook Pro 마이크');
  await expect(page.locator('#note')).toHaveText('A4');
  expect(await live(page)).toEqual(['mic']);
});

test('꺼져 있을 때 고르면 마이크를 열지 않고, 다시 열어도 기억한다', async ({ page }) => {
  await useDevices(page, { allowed: true });
  await select(page).selectOption(NEXT);
  expect(await page.evaluate(() => window.rig.requests)).toEqual([]);
  await page.reload();
  await expect(selected(page)).toHaveText(NEXT);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('G3');
  await page.click('#tuner-toggle');
  expect(await live(page)).toEqual([]);
});

test('쓰던 장치를 뽑으면 알려 주고, 다시 켜면 기본 입력으로 들으며, 꽂으면 고른 장치로 돌아온다', async ({ page }) => {
  await useDevices(page, { allowed: true });
  await select(page).selectOption(NEXT);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('G3');

  await plug(page, [MIC]);
  await expect(page.locator('#tuner-toggle')).toHaveText('튜너 켜기');
  await expect(page.locator('#tuner-error')).toContainText('연결이 끊겨');
  await expect(selected(page)).toHaveText(`${NEXT} (연결 안 됨)`);

  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('A4');
  await expect(selected(page)).toHaveText('기본 입력');
  await expect(page.locator('#tuner-error')).toContainText('기본 입력으로 듣고 있습니다');

  await page.click('#tuner-toggle');
  await plug(page, [MIC, INTERFACE]);
  await expect(selected(page)).toHaveText(NEXT);
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('G3');
  await expect(page.locator('#tuner-error')).toBeHidden();
});

test('채널 수를 알 수 없는 브라우저에서도 2번 입력의 소리를 듣는다', async ({ page }) => {
  await useDevices(page, { allowed: true });
  await page.evaluate((usb) => window.rig.plug([{ ...usb, channels: undefined }]), INTERFACE);
  await expect(options(page)).toHaveText(['기본 입력', 'Scarlett 2i2 USB']);
  await select(page).selectOption('Scarlett 2i2 USB');
  await page.click('#tuner-toggle');
  await expect(page.locator('#note')).toHaveText('G3');
});

test('언어를 바꾸면 고른 입력은 그대로 두고 목록과 안내의 글만 바뀐다', async ({ page }) => {
  await useDevices(page, { allowed: true });
  await select(page).selectOption(NEXT);
  await plug(page, [MIC]);
  await page.click('#tuner-toggle');
  await expect(page.locator('#tuner-error')).toContainText('기본 입력으로 듣고 있습니다');
  await page.locator('#language').selectOption('en');
  await expect(options(page)).toHaveText([
    'Default input', 'MacBook Pro 마이크', 'Input 2 · Scarlett 2i2 USB (not connected)',
  ]);
  await expect(page.locator('#tuner-error')).toContainText('using the default input');
  await page.locator('#language').selectOption('ja');
  await expect(options(page).last()).toHaveText('入力2 · Scarlett 2i2 USB (未接続)');
});
