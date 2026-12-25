import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const origin = 'https://singaway.test';
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const outboundDate = day(14);
const returnDate = day(17);
const trip = {
  origin: 'TPE', destination: '@city-SEL', outboundDate, returnDate,
  tripType: 'round_trip', adults: 2, currency: 'TWD', cabinClass: 'economy', direct: false,
  multiLegs: [
    { origin: 'TPE', destination: 'GMP', date: outboundDate },
    { origin: 'ICN', destination: 'TPE', date: returnDate },
  ],
};
const meta = { provider: 'serpapi', currency: 'TWD', cached: true, fetchedAt: new Date().toISOString() };
const airports = { TPE: '桃園國際機場', GMP: '金浦國際機場', ICN: '仁川國際機場' };
function flight(id, from, to, date, price, lowCost = 'none') {
  return {
    id, provider: 'serpapi', price, lowCost, currency: 'TWD', starKey: id, bookingToken: id,
    totalDurationMinutes: 150, stops: 0, airlines: ['測試航空'], layovers: [], extensions: ['Carbon emissions: 90 kg CO2'],
    carbonEmissions: { thisFlightKg: 90, typicalKg: 100, differencePercent: -10 },
    segments: [{
      airline: '測試航空', flightNumber: id, travelClass: 'Economy',
      airplane: from === 'TPE' ? 'Airbus A321' : '737 Max 8',
      originCode: from, destinationCode: to, originName: airports[from] ?? from, destinationName: airports[to] ?? to,
      departureTime: date + ' 10:00', arrivalTime: date + (from === 'TPE' ? ' 13:30' : ' 11:30'),
      durationMinutes: 150, extensions: ['Free Wi-Fi', 'USB outlets', '碳排放量 90 公斤'],
    }],
  };
}
const outbound = [
  flight('ZZ 10', 'TPE', 'GMP', outboundDate, 6000),
  flight('ZZ 11', 'TPE', 'ICN', outboundDate, 7000),
];
const inbound = [
  flight('ZZ 20', 'ICN', 'TPE', returnDate, 8000),
  flight('ZZ 21', 'GMP', 'TPE', returnDate, 9000),
];

function fixture(path, body) {
  switch (path) {
    case '/providers/status':
      return { defaultProvider: 'serpapi', providers: { serpapi: { configured: true } } };
    case '/providers/quota':
      return { quotas: [] };
    case '/flights/search':
      // No joint offer for the open jaw. Both one-way tabs must remain available.
      return { meta, offers: body.tripType !== 'one_way' ? [] :
        body.outboundDate === outboundDate ? outbound : inbound };
    case '/flights/terminals':
      return { terminals: body.flights.map(() => ({ from: '1', to: '2', fresh: true })) };
    case '/flights/operations':
      return { flights: [] };
    case '/flights/star':
      return {};
    case '/baggage/special':
      return { rules: [] };
    case '/flights/booking-options':
      return {
        meta,
        options: [0, 1].map((i) => ({
          bookWith: i ? '平台' : '官網', isAirline: !i, currency: 'TWD', price: i ? 5800 : 6000,
          separateTickets: false, bookingUrl: origin + '/never-visit',
          baggagePrices: ['1 free carry-on', i ? 'No checked bags' : '1 free checked bag'],
        })),
      };
  }
}

async function openResults(t, form, respond = fixture) {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 2440, height: 1200 }, hasTouch: true, serviceWorkers: 'block',
  });
  const errors = [];
  const requests = [];
  // No dev server, provider key, customer data or network fallback.
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/v1/')) {
      const path = url.pathname.slice('/api/v1'.length);
      requests.push(path);
      const json = respond(path, request.postDataJSON());
      if (json) return route.fulfill({ json });
      errors.push(path);
      return route.abort();
    }
    if (url.pathname === '/never-visit') {
      errors.push('Unexpected navigation');
      return route.abort();
    }
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL('../dist/' + asset, import.meta.url)) });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript((values) =>
    localStorage.setItem('singaway.form.v1', JSON.stringify(values)), form);
  await page.goto(origin);
  await page.locator('.search-button').click();
  return { page, requests, errors };
}

test('offline results, open jaw, previews, comparison and narrow columns', async (t) => {
  const { page, requests, errors } = await openResults(t, trip);
  const out = page.locator('.leg').first();
  const back = page.locator('.leg').nth(1);
  const toggle = out.locator('.filter-toggle');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await toggle.click();
  assert.equal(await out.locator('.filters').isVisible(), false);
  assert.equal(await back.locator('.filters').isVisible(), true);
  await toggle.click();
  const first = out.locator('article').first();
  const price = first.locator('.price strong');
  const tip = page.getByRole('tooltip');
  await price.hover();
  assert.doesNotMatch(await page.locator('.results-top').innerText(), /Google Flights|單程分開查價|合併查價/);
  await tip.waitFor();
  assert.match(await tip.innerText(), /3,000／人/);
  await price.click();
  await first.locator('.amenity-icons').hover();
  await page.waitForTimeout(250);
  assert.match(await tip.innerText(), /每人均價/);
  await page.keyboard.press('Escape');
  await tip.waitFor({ state: 'hidden' });
  await price.press('Enter');
  await page.locator('[role="tooltip"][data-pinned]').waitFor();
  await price.press('Space');
  await tip.waitFor({ state: 'hidden' });
  assert.equal(await first.locator('.choose').getAttribute('aria-pressed'), 'false');
  await first.locator('.flight-star').click();
  await first.locator('.flight-star[aria-pressed="true"]').waitFor();
  await first.locator('.dk-detail-btn').click();
  await first.locator('.dk-detail-drawer').waitFor();
  assert.match(await first.innerText(), /Airbus A321/);
  const seatMap = first.getByRole('link', { name: 'ZZ 10 座位圖' });
  assert.match(await seatMap.getAttribute('href'), /^https:\/\/seatmaps\.com\/zh-TW\/\?s=/);
  const [popup] = await Promise.all([page.context().waitForEvent('page'), seatMap.click()]);
  await popup.close();
  assert.equal(page.url(), origin + '/');
  const emissions = /碳排|二氧化碳|排放量|CO[2₂]|emissions|carbon|90 kg/i;
  assert.doesNotMatch(await first.innerText(), emissions);
  await first.locator('.amenity-icons').tap();
  await tip.waitFor();
  assert.doesNotMatch(await tip.innerText(), emissions);
  await page.keyboard.press('Escape');
  await first.locator('.route-baggage').tap();
  await tip.waitFor();
  assert.match(await tip.innerText(), /行李額度/);
  await page.keyboard.press('Escape');
  await first.locator('.choose').click();
  await back.locator('.choose').first().click();
  await page.locator('.ticket-tabs').waitFor();
  const timeline = await page.locator('.timeline').innerText();
  assert.match(timeline, /當地停留/);
  assert.match(timeline, /Airbus A321/);
  assert.match(timeline, /Boeing 737 Max 8/);
  assert.doesNotMatch(await page.locator('.sidebar').innerText(),
    /需自行安排交通|點選航段查看|去回程分開報價|未計入機場間交通費/);
  assert.match(await page.locator('.fare-bill').innerText(), /14,000/);
  const searches = () => requests.filter((p) => ['/flights/search', '/flights/booking-options'].includes(p));
  const baseline = searches();
  await page.locator('.summary').last().focus();
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('.summary-bag').first().evaluate((el) => el === document.activeElement));
  await tip.waitFor();
  await page.keyboard.press('Escape');
  // Capture the browser action without opening a tab or contacting a seller.
  await page.evaluate(() => {
    window.bookingCalls = [];
    window.open = (...args) => {
      window.bookingCalls.push(args);
      return null;
    };
  });
  const vendor = page.locator('.dk-vendor-btn').first();
  await vendor.hover();
  await tip.waitFor();
  assert.match(await tip.innerText(), /每人均價/);
  assert.deepEqual(await page.evaluate(() => window.bookingCalls), []);
  await vendor.click();
  await tip.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.bookingCalls), [
    [origin + '/never-visit', '_blank', 'noopener,noreferrer'],
  ]);
  await page.locator('.booking .text-action').click();
  const dialog = page.getByRole('dialog');
  const terms = dialog.locator('tbody tr');
  const count = await terms.count();
  await dialog.getByRole('checkbox').check();
  assert.ok(await terms.count() < count);
  await dialog.getByRole('checkbox').uncheck();
  assert.equal(await terms.count(), count);
  await dialog.locator('th[data-option] button').first().hover();
  await tip.waitFor();
  await page.keyboard.press('Escape');
  await tip.waitFor({ state: 'hidden' });
  assert.ok(await dialog.isVisible(), 'Escape dismisses the preview before its parent dialog');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('.ticket-tabs button').last().click();
  assert.match(await page.locator('.platform-context').innerText(), /ICN → TPE/);
  for (const [width, height] of [[2440, 840], [1920, 540], [1440, 840], [960, 840], [768, 840], [390, 840], [320, 840]]) {
    await page.setViewportSize({ width, height });
    if (width === 320) {
      await page.locator('.booking .text-action').tap();
      await dialog.waitFor();
      const bounds = await dialog.locator('th[data-option]').last().boundingBox();
      assert.ok(bounds.x + bounds.width <= width, 'Two price columns fit on the narrowest screen');
      await page.keyboard.press('Escape');
    }
    const swap = out.locator('.reverse-legs');
    await swap.scrollIntoViewIfNeeded();
    const clickable = await swap.evaluate((button) => {
      const { left, right, top, height } = button.getBoundingClientRect();
      return [left + 3, right - 3].every((x) =>
        button.contains(document.elementFromPoint(x, top + height / 2)));
    });
    assert.ok(clickable, 'Clipped swap button at ' + width);
    const overflow = await page.locator('.dk-flight-card,.leg-heading h2,.dk-detail-drawer,.sidebar-panel')
      .evaluateAll((boxes) => boxes.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.className));
    assert.deepEqual(overflow, [], 'Card overflow at ' + width + ': ' + overflow.join(', '));
  }
  assert.deepEqual(searches(), baseline);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  const chips = out.locator('.airport-chips');
  const icn = chips.getByRole('button', { name: /仁川/ });
  const gmp = chips.getByRole('button', { name: /金浦/ });
  await icn.tap();
  assert.equal(await out.locator('article').count(), 1);
  await gmp.tap();
  assert.equal(await out.locator('article').count(), 2);
  assert.equal(await chips.locator('[aria-pressed="true"]').count(), 2);
  await icn.tap();
  await toggle.tap();
  assert.equal(await chips.isVisible(), false);
  assert.equal(await out.locator('article').count(), 1);
  await toggle.tap();
  assert.equal(await gmp.getAttribute('aria-pressed'), 'true');
  await chips.getByRole('button', { name: '全部' }).tap();
  assert.equal(await out.locator('article').count(), 2);
  await icn.tap();
  await toggle.tap();
  await out.locator('.clear-filters').tap();
  assert.equal(await out.locator('article').count(), 2);
  assert.equal(await out.locator('.clear-filters').isDisabled(), true);
  assert.deepEqual(searches(), baseline);
  assert.deepEqual(errors, []);
});

test('multi-select airports, update opposite prices, fold rows and reuse refinements', async (t) => {
  const from = ['TPE', 'KHH', 'RMQ', 'TSA', 'HUN', 'CYI', 'TNN', 'MZG'];
  const to = ['ICN', 'GMP', 'CJU', 'PUS', 'CJJ', 'TAE', 'MWX', 'YNY'];
  const offers = from.flatMap((a, i) => to.map((b, j) =>
    flight('ZZ ' + (100 + i * 10 + j), a, b, outboundDate, 6000 + i * 100 + j * 10)));
  const queries = [];
  const { page, errors } = await openResults(t,
    { ...trip, tripType: 'one_way', origin: '@TW', destination: '@KR' },
    (path, body) => {
      if (path !== '/flights/search') return fixture(path, body);
      queries.push([body.origin, body.destination].join(' → '));
      return { meta, offers: offers.filter(({ segments: [s] }) =>
        body.origin.split(',').includes(s.originCode) && body.destination.split(',').includes(s.destinationCode)) };
    });
  const settings = page.locator('.leg-settings');
  const departures = settings.getByRole('group', { name: '出發機場' });
  const arrivals = settings.getByRole('group', { name: '抵達機場' });
  const airport = (row, name) => row.getByRole('button', { name });
  const fold = arrivals.locator('.fold');
  await fold.waitFor();
  await departures.locator('.fold').waitFor();
  assert.doesNotMatch(await settings.innerText(), /筆|人總價/);
  await fold.click();
  assert.equal(await arrivals.locator('.airport-chips button').count(), 9);
  assert.equal(await departures.locator('.fold').getAttribute('aria-expanded'), 'false');
  await fold.click();
  await airport(departures, /高雄/).click();
  await airport(departures, /台中/).click();
  assert.match(await airport(arrivals, /仁川/).innerText(), /6,100/);
  await airport(arrivals, /仁川/).click();
  await airport(arrivals, /金浦/).click();
  const cards = page.locator('.dk-flight-card');
  assert.equal(await cards.count(), 4);
  await airport(arrivals, /仁川/).click();
  assert.equal(await cards.count(), 2);
  assert.match(await airport(departures, /高雄/).innerText(), /6,110/);
  await airport(arrivals, /全部/).click();
  assert.equal(await cards.count(), 16);
  await settings.locator('.filter-toggle').click();
  assert.equal(await departures.isVisible(), false);
  await settings.locator('.filter-toggle').click();
  assert.equal(await departures.locator('[aria-pressed="true"]').count(), 2);
  await settings.locator('.clear-filters').click();
  await page.locator('.area-status').waitFor({ state: 'hidden' });
  const before = queries.length;
  await airport(arrivals, /仁川/).click();
  await page.waitForTimeout(250);
  assert.equal(queries.length, before);
  assert.equal(new Set(queries).size, queries.length);
  assert.deepEqual(errors, []);
});

test('low-cost limits apply to every leg from the toolbar and to one leg from its airlines', async (t) => {
  const kinds = ['all', 'none', 'some'];
  const { page, requests, errors } = await openResults(t, trip, (path, body) => {
    if (path !== '/flights/search' || body.tripType !== 'one_way') return fixture(path, body);
    const [from, to] = body.outboundDate === outboundDate ? ['TPE', 'GMP'] : ['ICN', 'TPE'];
    return { meta, offers: kinds.map((kind, i) =>
      flight('ZZ ' + (30 + i), from, to, body.outboundDate, 6000 + i * 1000, kind)) };
  });
  const toolbar = page.getByRole('button', { name: /^廉價航空/ });
  const cards = (i) => page.locator('.leg').nth(i).locator('article');
  const airlines = (i) => page.locator('.leg').nth(i).getByRole('button', { name: /^航空公司/ });
  const pick = async (menu, name) => {
    await menu.click();
    await page.getByRole('option', { name }).click();
  };
  await cards(1).first().waitFor();
  const before = requests.length;
  assert.match(await toolbar.innerText(), /廉航皆可/);
  await pick(toolbar, '不要廉航');
  for (const i of [0, 1]) {
    assert.equal(await cards(i).count(), 1);
    assert.match(await cards(i).innerText(), /7,000/);
    assert.match(await airlines(i).innerText(), /不要廉航/);
  }
  await airlines(1).click();
  assert.match(await page.getByRole('option', { name: /只要廉航/ }).innerText(), /6,000/);
  await page.getByRole('option', { name: /只要廉航/ }).click();
  assert.match(await cards(1).innerText(), /6,000/);
  assert.match(await cards(0).innerText(), /7,000/);
  assert.match(await toolbar.innerText(), /廉航依航段/);
  await page.locator('.leg').nth(1).locator('.clear-filters').click();
  assert.equal(await cards(1).count(), 3);
  await pick(toolbar, '廉航皆可');
  assert.equal(await cards(0).count(), 3);
  assert.equal(requests.slice(before).filter((path) => path === '/flights/search').length, 0);
  assert.deepEqual(errors, []);
});
