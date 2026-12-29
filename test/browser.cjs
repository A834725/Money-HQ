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
  const overrides = new Map();
  const server = createServer(async (request, response) => {
    if (!online) {
      request.socket.destroy();
      return;
    }
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/release-check.html') return response.writeHead(200, {
      'Content-Type': 'text/html', 'Cache-Control': 'no-store',
    }).end('<!doctype html><title>Release check</title>');
    const asset = pathname.slice(subpath.length) || 'index.html';
    const type = types[extname(asset)];
    if (!pathname.startsWith(subpath) || !type || !/^(?:js\/)?[\w.-]+$/.test(asset)) return response.writeHead(404).end();
    try {
      const file = overrides.get(asset) ?? await readFile(resolve(__dirname, '..', asset));
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(file);
    } catch { response.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port + subpath,
    disconnect: () => { online = false; },
    override: (name, value) => value === undefined ? overrides.delete(name) : overrides.set(name, value),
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

// Run these workflows in their own browser storage, leaving the legacy and worker tests independent.
async function checkV3(browser, base) {
  const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: browserName });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('moneyHQ.v1')));
  const dialog = page.locator('#dialog');
  const action = (root, name) => root.locator(`[data-action="${name}"]`).first().click();
  const save = async () => {
    await dialog.locator('#submit').click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const nav = name => page.locator(`#nav [data-id="${name}"]`).click();
  const undo = async () => {
    await page.locator('#settings').click();
    await action(dialog, 'changes');
    await action(dialog, 'undo');
    await dialog.waitFor({ state: 'hidden' });
  };
  try {
    await page.goto(base);
    await page.waitForSelector('.home-head');
    const before = await page.evaluate(async () => {
      const { initial } = await import('./js/storage.js');
      const s = initial();
      s.version = 4;
      s.categories = ['Food', 'Transport'];
      delete s.extras;
      delete s.preferences;
      s.balances.boi = 7000;
      const raw = JSON.stringify(s);
      localStorage.setItem('moneyHQ.v1', raw);
      return raw;
    });
    await page.reload();
    await page.waitForSelector('.home-head');
    assert.equal(await page.evaluate(() => localStorage.getItem('moneyHQ.v1.before-v3')), before);
    assert.deepEqual(await page.locator('.overview-accounts [data-account]').evaluateAll(nodes =>
      nodes.map(n => n.dataset.account)), ['boi', 'revolut', 'vault', 't212']);
    await action(page, 'one-off');
    await dialog.locator('[name=account]').selectOption('revolut');
    await dialog.locator('[name=amount]').fill('120');
    await dialog.locator('[name=fuel]').fill('130');
    await dialog.locator('#submit').click();
    await dialog.getByText('Fuel cannot exceed', { exact: false }).waitFor();
    assert.equal((await state()).transactions.length, 0);
    await dialog.locator('[name=fuel]').fill('90');
    await action(dialog, 'add-part');
    const part = dialog.locator('.deposit-line').last();
    await part.locator('[name=source]').selectOption('winnings');
    await part.locator('[name=amount]').fill('30');
    assert.match(await dialog.locator('#deposit-preview').innerText(), /€150.00/);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await save();
    const recorded = await state();
    assert.equal(recorded.balances.boi, 10000);
    assert.equal(recorded.balances.revolut, 12000);
    assert.equal(recorded.transactions.length, 2);
    assert.equal(recorded.transactions[1].fuel, 9000);
    assert.equal(await page.locator('.fuel strong').innerText(), '€90.00');
    assert.equal(await page.locator('.safe strong').innerText(), '€30.00');
    await action(page, 'log-fuel');
    assert.equal(await dialog.locator('[name=account]').inputValue(), 'revolut');
    await dialog.locator('[name=amount]').fill('19.50');
    await save();
    assert.equal((await state()).balances.revolut, 10050);
    assert.equal(await page.locator('.safe strong').innerText(), '€30.00');
    // Keep this test within one month even on the last day of the month.
    await action(page, 'safe');
    await dialog.locator('[name=nextPay]').fill(recorded.transactions[0].date);
    await save();
    await action(page, 'fuel');
    assert.match(await dialog.innerText(), /€70.50/);
    await action(dialog, 'fuel-budget');
    assert.equal(await dialog.locator('[name=category]').inputValue(), 'Fuel');
    await dialog.locator('[name=amount]').fill('100');
    await save();
    assert.equal(await page.locator('.fuel strong').innerText(), '€80.50');
    assert.equal(await page.locator('.safe strong').innerText(), '€20.00');
    await action(page, 'safe');
    await action(dialog, 'simulate');
    await dialog.locator('[name=purchase]').fill('15');
    assert.match(await dialog.locator('#simulation').innerText(), /€5.00/);
    await dialog.locator('#close').click();
    assert.equal((await state()).transactions.length, 3);

    await nav('activity');
    await page.getByRole('button', { name: /^Edit Fuel on/ }).click();
    await dialog.locator('[name=amount]').fill('21');
    await save();
    assert.equal((await state()).balances.revolut, 9900);
    await undo();
    assert.equal((await state()).balances.revolut, 10050);
    await action(page, 'statement');
    const date = recorded.transactions[0].date;
    await dialog.locator('#statement-file').setInputFiles({
      name: 'statement.csv', mimeType: 'text/csv',
      buffer: Buffer.from(`Date,Description,Amount\n${date},Pump,-19.50\n${date},"Cafe, lunch",-4.25`),
    });
    await dialog.getByText('Possible duplicate').waitFor();
    assert.deepEqual(await dialog.locator('select').evaluateAll(nodes => nodes.map(n => n.value)), ['', '']);
    await dialog.locator('[name=entry1]').selectOption('Food');
    await save();
    assert.equal((await state()).balances.revolut, 9625);
    await nav('spending');
    await page.locator('.switcher [data-id=calendar]').click();
    assert.match(await page.locator('.dashboard .stack').innerText(), /Cafe, lunch/);
    await page.locator('.switcher [data-id=reports]').click();
    const report = await page.locator('#report').innerText();
    assert.match(report, /Gift\s*€120.00/);
    assert.match(report, /Net winnings\s*€30.00/);
    assert.match(report, /Total fuel spending\s*€19.50/);
    assert.match(report, /Wages\s*€0.00/);
    assert.match(report, /€196.25/);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#nav').isVisible(), false);
    assert.equal(await page.locator('#report').isVisible(), true);
    await page.emulateMedia({ media: 'screen' });
    await page.locator('#privacy').click();
    await page.waitForSelector('#privacy[aria-pressed=true]');
    assert.equal(await page.locator('[data-action=print]').count(), 0);
    assert.doesNotMatch(await page.locator('#report').innerText(), /€\d|Cafe, lunch/);
    await page.reload();
    await page.waitForSelector('.home-head');
    assert.equal((await state()).balances.revolut, 9625);
    assert.equal((await state()).privacy, true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function run() {
  const browser = await engine.launch(options);
  let server;
  try {
    if (!process.env.MONEY_HQ_URL) server = await serve();
    const base = process.env.MONEY_HQ_URL || server.url;
    await require('./browser-v4.cjs')(browser, base);
    await checkV3(browser, base);
    const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: browserName });
    let page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    const dialogMessages = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(error); });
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
    const openTab = async name => {
      const root = { Overview:'Home', Activity:'Activity', Spending:'Insights', Goals:'Plan', Payday:'Plan',
        Plan:'Plan', Events:'Plan', Review:'Insights', Calendar:'Insights', Reports:'Insights' }[name];
      await page.getByRole('navigation').getByRole('button', { name: root, exact: true }).click();
      const section = name === 'Plan' ? 'Forecasts' : name;
      if (['Payday','Forecasts','Events','Review','Calendar','Reports'].includes(section)) {
        await page.locator('.switcher').getByRole('button', { name: section, exact: true }).click();
      }
    };
    const modal = page.getByRole('dialog');
    const save = async (closes = true) => {
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
      if (closes) await page.getByRole('dialog').waitFor({ state: 'hidden' });
    };
    const chart = page.getByRole('slider');
    await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    assert.equal((await state()).version, 6);
    assert.equal((await state()).balances.revolut, 4000);
    assert.match(await page.locator('#main').innerText(), /€150.00/);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    assert.match(await chart.getAttribute('aria-valuetext'), /€150.00/);
    await chart.fill('0');
    assert.match(await chart.getAttribute('aria-valuetext'), /€160.00/);
    const canvas = page.locator('#chart');
    await canvas.tap({ position: { x: (await canvas.boundingBox()).width - 8, y: 30 } });
    assert.match(await chart.getAttribute('aria-valuetext'), /€150.00/);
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
    assert.equal(await page.getByRole('button', { name: /^Edit transfer/ }).count(), 1);
    await page.getByRole('button', { name: /^Edit transfer/ }).click();
    await modal.getByLabel('Amount (€)').fill('6.42');
    await save();
    assert.equal((await state()).balances.boi, 10642);
    await page.getByRole('button', { name: /^Edit transfer/ }).click();
    await modal.getByRole('button', { name: 'Delete', exact: true }).click();
    await modal.waitFor({ state: 'hidden' });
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
    await save(false);
    await modal.locator('#form-error').waitFor();
    assert.match(await modal.locator('#form-error').innerText(), /unreserved/);
    await modal.getByRole('button', { name: 'Close', exact: true }).click();

    await openTab('Spending');
    await page.locator('#main').getByRole('button', { name: 'Add', exact: true }).first().click();
    await modal.getByLabel('Monthly limit (€)').fill('50');
    await save();
    assert.match(await page.locator('#main').innerText(), /Daily allowance/);
    await page.locator('#main').getByRole('button', { name: 'Add', exact: true }).last().click();
    await modal.getByLabel('Expense name').fill('College travel');
    await modal.getByLabel('Repeats').selectOption('yearly');
    await modal.getByLabel('Amount (€)').fill('18');
    const yesterday = await page.evaluate(async () => {
      const { today, shiftDay } = await import('./js/finance.js');
      return shiftDay(today(), -1);
    });
    await modal.getByLabel('First due date').fill(yesterday);
    await save();
    assert.match(await page.locator('#main').innerText(), /College travel/);
    assert.match(await page.locator('#main').innerText(), /Overdue in the past 30 days/);
    await page.getByRole('button', { name: 'Previous month' }).click();
    assert.equal(await page.locator('.trend-month[aria-pressed=true]').count(), 1);
    await page.getByRole('button', { name: 'This month', exact: true }).click();

    await page.getByRole('button', { name: 'Settings' }).click();
    await modal.getByRole('button', { name: 'Manage categories' }).click();
    await modal.getByRole('button', { name: 'Edit Food & coffee', exact: true }).click();
    await modal.getByLabel('Category name').fill('Groceries');
    await save();
    assert.equal((await state()).budgets[0].category, 'Groceries');
    await page.getByRole('button', { name: 'Settings' }).click();
    await modal.getByRole('button', { name: 'Manage categories' }).click();
    await modal.getByRole('button', { name: 'Edit <img src=x onerror=alert(1)>', exact: true }).click();
    await modal.getByLabel('Category name').fill('Lunch');
    await save();
    assert.equal((await state()).transactions[0].category, 'Lunch');

    await openTab('Payday');
    await page.getByLabel('Pay received (€)').fill('100.01');
    await page.getByRole('button', { name: 'Suggest allocation' }).click();
    assert.match(await page.locator('#suggestion-detail').innerText(), /€18.00 overdue/);
    await openTab('Spending');
    await page.getByRole('button', { name: 'Payments', exact: true }).click();
    await modal.getByRole('button', { name: 'Mark paid', exact: true }).click();
    await modal.getByRole('button', { name: 'Undo paid', exact: true }).waitFor();
    assert.equal((await state()).recurring[0].paid.length, 1);
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await openTab('Payday');
    await page.getByRole('button', { name: 'Suggest allocation' }).click();
    assert.match(await page.locator('#suggestion-detail').innerText(), /€0.00 in the vault for bills/);
    await page.getByRole('button', { name: 'Save preset' }).click();
    await modal.getByLabel('Preset name').fill('Term time');
    await save();
    const savedDefaults = (await state()).allocation;
    await page.getByRole('button', { name: 'Record pay cheque' }).click();
    await page.getByRole('status').getByText('Pay cheque recorded.').waitFor();
    assert.equal((await state()).transactions[0].amount, 10001);
    assert.deepEqual((await state()).allocation, savedDefaults);
    assert.equal((await state()).presets[0].name, 'Term time');

    await openTab('Plan');
    await page.getByRole('button', { name: 'Set opening basis' }).click();
    await modal.getByLabel('Unrecorded net capital (€)', { exact: true }).fill('10.00');
    await save();
    assert.match(await page.locator('#main').innerText(), /Gain \/ loss/);
    await page.getByRole('button', { name: 'Forecast', exact: true }).click();
    await page.getByLabel('Scenario').selectOption('optimistic');
    await page.getByLabel('Time horizon').selectOption('10');
    await page.getByLabel('Monthly income (€)').fill('100');
    await page.getByLabel('Monthly spending (€)').fill('75');
    await page.getByLabel('Monthly investment (€)').fill('15');
    await page.getByRole('button', { name: 'Investments', exact: true }).click();
    await page.getByRole('button', { name: 'Forecast', exact: true }).click();
    assert.equal(await page.getByLabel('Monthly investment (€)').inputValue(), '15');
    await page.getByRole('button', { name: 'Update projection' }).click();
    await page.locator('#projection-summary').getByText(/10-year projection at 8%/).waitFor();
    assert.equal((await state()).plans.forecast.contribution, 1500);
    await page.reload();
    await openTab('Plan');
    await page.getByRole('button', { name: 'Forecast', exact: true }).click();
    assert.match(await page.locator('#projection-summary').innerText(), /10-year projection at 8%/);
    assert.equal(await page.getByLabel('Monthly investment (€)').inputValue(), '15.00');

    await page.getByRole('button', { name: 'Privacy mode' }).click();
    await page.waitForFunction(() => document.getElementById('projection-value').textContent === '€••••');
    assert.equal(await page.getByRole('slider').count(), 0);
    assert.equal(await page.getByLabel('Monthly income (€)').count(), 0);
    await openTab('Payday');
    assert.equal(await page.getByLabel('Pay received (€)').count(), 0);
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
    const recovery = await page.evaluate(() => JSON.parse(localStorage.getItem('moneyHQ.v1.before-restore')));
    assert.equal(recovery.goals[0].name, 'Emergency reserve');
    assert.equal(recovery.plans.forecast.contribution, 1500);
    assert.equal((await state()).plans.forecast.contribution, 0);
    assert.equal(dialogMessages.length, 2);
    assert.equal(errors.length, 0, errors.join('\n'));

    for (const width of [320, 375, 390, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const button of await page.getByRole('navigation').getByRole('button').all()) {
        const target = await button.boundingBox();
        assert.ok(target.width >= 44 && target.height >= 44, 'Navigation touch target at ' + width);
      }
      for (const tab of ['Overview', 'Activity', 'Spending', 'Goals', 'Payday', 'Plan', 'Events', 'Review', 'Calendar', 'Reports']) {
        await openTab(tab);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, tab + ' at ' + width);
      }
    }
    await openTab('Overview');
    await page.getByRole('button', { name: 'Edit balances' }).click();
    await page.setViewportSize({ width: 320, height: 640 });
    assert.equal(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await modal.getByLabel('Outstanding debt (€)').fill('12');
    await save();
    await openTab('Activity');
    await page.getByLabel('Search').fill('adjustment');
    await page.getByRole('button', { name: /^Edit balance adjustment/ }).click();
    const correction = modal.getByLabel('Signed change (€)', { exact: true });
    await correction.fill('8.50');
    await modal.getByRole('button', { name: 'Change sign for Signed change (€)' }).click();
    assert.equal(await correction.inputValue(), '-8.50');
    await modal.getByRole('button', { name: 'Change sign for Signed change (€)' }).click();
    await save();
    assert.equal((await state()).balances.debt, 850);
    await page.getByRole('button', { name: /^Edit balance adjustment/ }).click();
    await modal.getByRole('button', { name: 'Delete', exact: true }).click();
    await modal.waitFor({ state: 'hidden' });
    assert.equal((await state()).balances.debt, 0);

    const other = await context.newPage();
    await other.goto(base);
    await other.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Privacy mode' }).click();
    await page.getByRole('button', { name: 'Privacy mode', pressed: true }).waitFor();
    await other.getByRole('button', { name: 'Privacy mode' }).click();
    await other.getByRole('status').getByText('Records changed in another tab.', { exact: false }).waitFor();
    assert.equal((await state()).privacy, true);
    await other.close();

    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const oldCache = await page.evaluate(async () => {
      const prefix = 'money-hq-shell:' + (await navigator.serviceWorker.ready).scope + ':';
      return (await caches.keys()).find(key => key.startsWith(prefix));
    });
    assert.ok(oldCache);
    if (server) {
      const worker = await readFile(resolve(__dirname, '../sw.js'), 'utf8');
      const staged = worker.replace(/const REVISION = '[^']+';/, "const REVISION = 'update-check';");
      const waitForWorker = expected => page.evaluate(async expected => {
        const registration = await navigator.serviceWorker.ready;
        const state = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Worker did not become ' + expected)), 6000);
          registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            const monitor = () => {
              if (worker.state === expected) { clearTimeout(timer); resolve(worker.state); }
            };
            worker.addEventListener('statechange', monitor);
            monitor();
          }, { once: true });
        });
        await registration.update();
        return state;
      }, expected);
      server.override('styles.css', 'body { color: red }');
      server.override('sw.js', staged);
      assert.equal(await waitForWorker('redundant'), 'redundant');
      assert.ok(await page.evaluate(key => caches.has(key), oldCache));
      server.override('styles.css');
      // Change script bytes again so WebKit retries installation.
      server.override('sw.js', staged + '\n// Verified retry\n');
      assert.equal(await waitForWorker('installed'), 'installed');
      await page.getByText('A new version is ready.', { exact: false }).waitFor();
      assert.ok(await page.evaluate(key => caches.has(key), oldCache));
      const replacement = await context.newPage();
      await replacement.goto(new URL('../release-check.html', base).href);
      await page.close();
      page = replacement;
      page.setDefaultTimeout(7000);
      page.on('pageerror', error => { errors.push(error.message); console.error(error); });
      await page.waitForFunction(async key => !(await caches.has(key)), oldCache);
      await page.goto(base);
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    }
    await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    if (server) {
      server.disconnect();
      await assert.rejects(fetch(base));
    } else await context.setOffline(true);
    await page.reload();
    await openTab('Activity');
    await page.getByRole('button', { name: 'Add transaction' }).click();
    await page.getByRole('dialog').getByLabel('Amount (€)').fill('1.77');
    await save();
    assert.equal((await state()).balances.revolut, 3823);
    await page.reload();
    assert.equal((await state()).balances.revolut, 3823);
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log(browserName + ': migration, one-offs, fuel, undo, statements, reports, charts, editing, goals, spending, payday, forecast, backup, privacy, responsive layout and offline writes passed.');
  } finally {
    server?.close();
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
