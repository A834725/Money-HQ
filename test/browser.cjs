// Run with Playwright available on Node's module path.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const { once } = require('node:events');

async function serve() {
  const subpath = '/Money-HQ/';
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  let online = true;
  const server = createServer(async (request, response) => {
    if (!online) {
      request.socket.destroy();
      return;
    }
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const asset = pathname.slice(subpath.length) || 'index.html';
    const type = types[extname(asset)];
    if (!pathname.startsWith(subpath) || !type || !/^(?:js\/)?[\w.-]+$/.test(asset)) return response.writeHead(404).end();
    try {
      const file = await readFile(resolve(__dirname, '..', asset));
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(file);
    } catch { response.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port + subpath,
    disconnect: () => { online = false; },
    close: () => server.close(),
  };
}
const browserName = process.env.MONEY_HQ_BROWSER || 'chromium';
const engine = { chromium, webkit }[browserName];
const options = process.env.MONEY_HQ_CHROMIUM_PATH ? { executablePath: process.env.MONEY_HQ_CHROMIUM_PATH } : {};
const legacy = {
  balances: { boi: 100, revolut: 40, vault: 0, t212: 10, debt: 0 },
  allocation: { boi: 40, revolut: 30, vault: 20, t212: 10 },
  transactions: [{ type: 'expense', amount: 10, category: '<img src=x onerror=alert(1)>', note: '<script>bad</script>', date: '2024-01-30T12:00:00.000Z' }],
};

async function run() {
  const browser = await engine.launch(options);
  let server;
  try {
    if (!process.env.MONEY_HQ_URL) server = await serve();
    const base = process.env.MONEY_HQ_URL || server.url;
    const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: browserName });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    const dialogMessages = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => {
      dialogMessages.push(dialog.message());
      return dialog.accept();
    });
    await page.route(/seed\.html$/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Test setup</title>' }));
    await page.goto(new URL('seed.html', base).href);
    await page.evaluate(data => localStorage.setItem('moneyHQ.v1', JSON.stringify(data)), legacy);
    await page.unroute(/seed\.html$/);
    await page.goto(base);
    const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('moneyHQ.v1')));
    const openTab = name => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
    const modal = page.getByRole('dialog');
    const save = () => modal.getByRole('button', { name: 'Save', exact: true }).click();
    const chart = page.getByRole('slider');
    await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    assert.equal((await state()).version, 2);
    assert.equal((await state()).balances.revolut, 4000);
    assert.match(await page.locator('#main').innerText(), /€150.00/);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    assert.match(await chart.getAttribute('aria-valuetext'), /€150.00/);
    await chart.fill('0');
    assert.match(await chart.getAttribute('aria-valuetext'), /€160.00/);
    assert.equal(await page.locator('img[src=x]').count(), 0);

    await openTab('Activity');
    await page.getByRole('button', { name: 'Add transaction' }).click();
    await modal.getByLabel('Transaction type').selectOption('transfer');
    await modal.getByLabel('Amount (€)').fill('10.18');
    await modal.getByLabel('Date', { exact: true }).fill('2024-01-20');
    await save();
    assert.equal((await state()).balances.boi, 11018);
    assert.equal((await state()).balances.revolut, 2982);
    await page.getByLabel('Search').fill('Transfer');
    assert.equal(await page.getByRole('button', { name: 'Edit', exact: true }).count(), 1);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await modal.getByLabel('Amount (€)').fill('6.42');
    await save();
    assert.equal((await state()).balances.boi, 10642);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await modal.getByRole('button', { name: 'Delete', exact: true }).click();
    assert.equal((await state()).balances.boi, 10000);

    await openTab('Goals');
    await page.getByRole('button', { name: 'New goal' }).click();
    await modal.getByLabel('Goal name').fill('Emergency reserve');
    await modal.getByLabel('Target (€)').fill('300.00');
    await modal.getByLabel('Goal type').selectOption('emergency');
    await save();
    await page.getByRole('button', { name: 'Add contribution' }).click();
    await modal.getByLabel('Amount (€)').fill('20');
    await save();
    assert.equal((await state()).balances.boi, 10000);
    assert.equal((await state()).goals[0].contributions[0].amount, 2000);
    await page.getByRole('button', { name: 'Add contribution' }).click();
    await modal.getByLabel('Amount (€)').fill('90');
    await save();
    assert.match(await modal.locator('#form-error').innerText(), /unreserved/);
    await modal.getByRole('button', { name: 'Close', exact: true }).click();

    await openTab('Spending');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await modal.getByLabel('Monthly limit (€)').fill('50');
    await save();
    assert.match(await page.locator('#main').innerText(), /Daily allowance/);
    await page.getByRole('button', { name: 'Add', exact: true }).last().click();
    await modal.getByLabel('Expense name').fill('College travel');
    await modal.getByLabel('Amount (€)').fill('18');
    await save();
    assert.match(await page.locator('#main').innerText(), /College travel/);

    await openTab('Payday');
    await page.getByLabel('Pay received (€)').fill('100.01');
    await page.getByRole('button', { name: 'Suggest allocation' }).click();
    assert.match(await page.locator('#suggestion-detail').innerText(), /€18.00/);
    await page.getByRole('button', { name: 'Save preset' }).click();
    await modal.getByLabel('Preset name').fill('Term time');
    await save();
    await page.getByRole('button', { name: 'Record pay cheque' }).click();
    assert.equal((await state()).transactions[0].amount, 10001);
    assert.equal((await state()).presets[0].name, 'Term time');

    await openTab('Plan');
    await page.getByRole('button', { name: 'Set opening basis' }).click();
    await modal.getByLabel('Unrecorded net capital (€)').fill('10.00');
    await save();
    assert.match(await page.locator('#main').innerText(), /Gain \/ loss/);
    await page.getByRole('button', { name: 'Forecast' }).click();
    await page.getByLabel('Scenario').selectOption('optimistic');
    await page.getByLabel('Time horizon').selectOption('10');
    await page.getByLabel('Monthly income (€)').fill('100');
    await page.getByLabel('Monthly spending (€)').fill('75');
    await page.getByLabel('Monthly investment (€)').fill('15');
    await page.getByRole('button', { name: 'Update projection' }).click();
    assert.match(await page.locator('#projection-summary').innerText(), /10-year projection at 8%/);

    await page.getByRole('button', { name: 'Privacy mode' }).click();
    assert.equal(await page.locator('#projection-value').innerText(), '€••••');
    await page.getByRole('button', { name: 'Settings' }).click();
    await modal.getByLabel('Appearance').selectOption('dark');
    await save();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');

    await page.getByRole('button', { name: 'Settings' }).click();
    await modal.locator('input[type=file]').setInputFiles({
      name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":2}'),
    });
    await modal.getByText('Backup could not be restored', { exact: false }).waitFor();
    assert.equal((await state()).goals.length, 1);
    await modal.locator('input[type=file]').setInputFiles({
      name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)),
    });
    await modal.waitFor({ state: 'hidden' });
    assert.equal((await state()).balances.revolut, 4000);
    assert.equal((await state()).goals.length, 0);
    assert.equal(dialogMessages.length, 2);
    assert.equal(errors.length, 0, errors.join('\n'));

    for (const width of [320, 375, 390, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ['Overview', 'Activity', 'Spending', 'Goals', 'Payday', 'Plan']) {
        await openTab(tab);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, tab + ' at ' + width);
      }
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.ok(await page.evaluate(async () => caches.has('money-hq-shell:' + (await navigator.serviceWorker.ready).scope + ':2.0.0')));
    if (server) {
      server.disconnect();
      await assert.rejects(fetch(base));
    } else await context.setOffline(true);
    await page.reload();
    await openTab('Activity');
    await page.getByRole('button', { name: 'Add transaction' }).click();
    await modal.getByLabel('Amount (€)').fill('1.77');
    await save();
    assert.equal((await state()).balances.revolut, 3823);
    await page.reload();
    assert.equal((await state()).balances.revolut, 3823);
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log(browserName + ': migration, charts, editing, goals, spending, payday, forecast, backup, privacy, responsive layout and offline writes passed.');
  } finally {
    server?.close();
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
