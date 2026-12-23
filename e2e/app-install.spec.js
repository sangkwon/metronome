import { chromium, expect, test } from '@playwright/test';
import { startServer } from './server.js';

test('한 번 연 뒤에는 서버가 꺼져도 열리고 재생된다', async ({ page }) => {
  const server = await startServer();
  try {
    await page.goto(server.url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
  } finally {
    await server.close();
  }
  await page.reload();
  await page.fill('#bpm', '240');
  await page.click('#play');
  await expect(page.locator('#bars')).toHaveText('1');
});

test('크롬의 앱 설치 조건을 만족한다', async ({ baseURL }, testInfo) => {
  // 시크릿 창에서는 설치할 수 없으므로 일반 프로필로 연다.
  const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), { channel: 'chromium' });
  try {
    const page = await context.newPage();
    await page.goto(baseURL);
    await expect(page.locator('#install')).toBeVisible();
    const session = await context.newCDPSession(page);
    const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
  } finally {
    await context.close();
  }
});
