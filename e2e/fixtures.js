import { test as base, expect } from '@playwright/test';

export { expect };

// 페이지를 열고, 오디오 시계에 예약된 소리를 기록한다. 스크립트 오류가 나면 테스트가 실패한다.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.addInitScript(() => {
      window.scheduled = [];
      const { start, stop } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (time) {
        this.click = { time, scheduledAt: this.context.currentTime, peak: Math.max(...this.buffer.getChannelData(0)) };
        window.scheduled.push(this.click);
        return start.call(this, time);
      };
      AudioBufferSourceNode.prototype.stop = function () {
        this.click.cancelled = true;
        return stop.call(this);
      };
    });

    await page.goto('./');
    await use(page);
    expect(errors).toEqual([]);
  },
});

// 취소되지 않고 실제로 울리는 소리
export const clicks = (page) => page.evaluate(() => window.scheduled.filter((click) => !click.cancelled));

export async function waitForClicks(page, count) {
  await expect.poll(async () => (await clicks(page)).length, { timeout: 15000, intervals: [50] })
    .toBeGreaterThanOrEqual(count);
  return clicks(page);
}

export const intervals = (list) => list.slice(1).map((click, i) => click.time - list[i].time);

// 'A'는 강한 첫 박, 'b'는 보통 박, 's'는 약한 박
export const pattern = (list) => list.map(({ peak }) => (peak > 0.8 ? 'A' : peak > 0.45 ? 'b' : 's')).join('');

export const meter = (page, id) => page.locator(`[name="meter"][value="${id}"]`);
