// Optional integration check. Uses the project's existing Playwright installation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { openWorkshop } from './booking.mjs';
import { listenAs } from './http.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const errors = [];

async function checkScreen(page, name) {
  const fits = await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  assert.ok(fits, `${name} 横向溢出`);
  if (process.env.WORKSHOP_SHOTS) {
    await page.screenshot({ path: join(process.env.WORKSHOP_SHOTS, name + '.png'), fullPage: true });
  }
}

async function withWorkshop(scenario) {
  const workshop = openWorkshop();
  const sites = [];
  const context = await browser.newContext();
  context.setDefaultTimeout(5000);
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  try {
    const pages = [];
    for (const [member, width] of [['A', 1024], ['B', 320]]) {
      const site = await listenAs(workshop, member);
      sites.push(site);
      const page = await context.newPage();
      await page.setViewportSize({ width, height: 760 });
      await page.goto(site.url);
      await page.getByRole('button', { name: '报名参加' }).waitFor();
      pages.push(page);
    }
    await scenario(...pages);
  } finally {
    await context.close();
    await Promise.all(sites.map(site => site.close()));
    workshop.close();
  }
}

try {
  await withWorkshop(async (a, b) => {
    await a.keyboard.press('Tab');
    assert.equal(await a.getByRole('button').evaluate(el => el.matches(':focus-visible')), true);
    await checkScreen(a, 'desktop');
    await checkScreen(b, 'mobile');
    await a.keyboard.press('Enter');
    await a.getByRole('button', { name: '已报名' }).waitFor();
    assert.equal(await a.getByRole('button').evaluate(el => el === document.activeElement), true);
    await b.getByRole('button', { name: '报名参加' }).click();
    await b.getByRole('button', { name: '名额已满' }).waitFor();
    assert.match(await b.getByRole('status').textContent(), /刚被领走/);
    await checkScreen(b, 'conflict');
    await a.reload();
    await a.getByRole('button', { name: '已报名' }).waitFor();
    await checkScreen(a, 'confirmed');
    await b.reload();
    await b.getByRole('button', { name: '名额已满' }).waitFor();
    assert.match(await b.getByRole('status').textContent(), /本场已满/);
    console.log('通过 · 键盘、焦点、窄屏、两个账号竞争、刷新');
  });

  await withWorkshop(async a => {
    const requests = [];
    await a.route('**/api/registration', async route => {
      requests.push(route.request().method());
      if (route.request().method() === 'PUT') {
        // The server commits, but this response never reaches the page.
        const reply = await route.fetch();
        assert.equal(reply.status(), 201);
        await route.abort('connectionreset');
      } else {
        await route.continue();
      }
    });
    await a.getByRole('button', { name: '报名参加' }).click();
    await a.getByRole('button', { name: '重新查询' }).waitFor();
    assert.match(await a.getByRole('status').textContent(), /结果待确认/);
    await checkScreen(a, 'unknown');
    await a.getByRole('button', { name: '重新查询' }).click();
    await a.getByRole('button', { name: '已报名' }).waitFor();
    assert.deepEqual(requests, ['PUT', 'GET']);
    console.log('通过 · 丢失写入响应后只重新查询，没有再次提交');
  });
  await withWorkshop(async a => {
    await a.route('**/api/registration', route => route.fulfill({ json: {} }), { times: 1 });
    await a.reload();
    await a.getByRole('button', { name: '重新查询' }).waitFor();
    assert.match(await a.getByRole('status').textContent(), /无法获取/);
    await a.getByRole('button', { name: '重新查询' }).click();
    await a.getByRole('button', { name: '报名参加' }).waitFor();
    console.log('通过 · 不完整的响应不会让页面误报名额，恢复后可继续');
  });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
