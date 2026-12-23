import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  flightServices,
  isPoor,
  segmentServices,
  serviceKinds,
  servicesByFlight,
  serviceText,
  terminalLabel,
  terminalName,
} from './flightServices';

it('distinguishes streaming on a personal device from on-demand video and live TV', () => {
  for (const [raw, label, kind] of [
    ['Stream media to your device', '自備裝置串流影音', 'stream'],
    ['On-demand video', '隨選影音', 'video'],
    ['Wi-Fi', 'Wi-Fi（費用未提供）', 'wifi'],
    ['Live TV', '直播電視', 'video'],
    ['In-seat USB outlet', '座椅 USB 插座', 'power'],
    ['Wi‑Fi for a fee', '付費 Wi-Fi', 'wifi'],
    ['Below average legroom (79 公分)', '椅距 79 公分（較窄）', 'seat'],
  ]) {
    assert.equal(serviceText(raw), label);
    assert.deepEqual(serviceKinds(label), [kind]);
  }
});

it('shares common features and labels the flights that have a different service', () => {
  const features = flightServices({
    extensions: ['Free Wi-Fi'],
    segments: [
      { flightNumber: 'A 1', extensions: ['Free Wi-Fi', 'On-demand video'] },
      {
        flightNumber: 'B 2',
        extensions: ['Stream media to your device', 'Carbon emissions estimate: 40 kg'],
      },
    ],
    layovers: [],
  });
  assert.deepEqual(
    features.map((f) => [f.text, f.flights]),
    [
      ['免費 Wi-Fi', ''],
      ['隨選影音', 'A 1'],
      ['自備裝置串流影音', 'B 2'],
    ],
  );
});

it('lists the full services of each flight in the same order, without repeating shared ones', () => {
  const { flights, shared } = servicesByFlight({
    extensions: ['Free Wi-Fi', 'Meal provided', 'Checked baggage for a fee'],
    segments: [
      { flightNumber: 'A 1', extensions: ['Free Wi-Fi', 'In-seat USB outlet'], legroom: '31 in' },
      { flightNumber: 'B 2', extensions: ['On-demand video', 'Free Wi-Fi', 'In-seat USB outlet'] },
      { flightNumber: 'C 3', extensions: [] },
    ],
    layovers: [],
  });
  assert.deepEqual(
    flights.map((items) => items.map((item) => item.text)),
    [
      ['椅距 31 英吋', '座椅 USB 插座', '免費 Wi-Fi'],
      ['座椅 USB 插座', '免費 Wi-Fi', '隨選影音'],
      [],
    ],
  );
  assert.deepEqual(
    shared.map((item) => item.text),
    ['提供餐點'],
  );
});

it('shows terminals only from supplied values', () => {
  assert.equal(terminalLabel('Terminal 1'), 'T1');
  assert.equal(terminalLabel('T2'), 'T2');
  assert.equal(terminalLabel('I'), 'I');
  for (const missing of [undefined, 'N/A', 'Terminal N/A', '—', 'unknown']) {
    assert.equal(terminalLabel(missing), '未提供');
    assert.equal(terminalName(terminalLabel(missing)), '航廈未提供');
  }
  // An airport without terminal numbers is not missing data.
  assert.equal(terminalLabel('M'), '');
  assert.equal(terminalName(terminalLabel('I')), '國際線航廈');
  assert.equal(terminalName(terminalLabel('2')), '航廈 T2');
});

it('marks only below-average conditions', () => {
  for (const text of ['椅距 74 公分（較窄）', '不含', '無', '需加購', '不供餐', '不可退票'])
    assert.equal(isPoor(text), true, text);
  for (const text of ['椅距 79 公分（一般）', '付費 Wi-Fi', '未提供', '1 × 23 kg', '免費選位', '無憂飛'])
    assert.equal(isPoor(text), false, text);
});

it('translates outlet variants without treating partial availability as a seat type', () => {
  for (const [text, expected] of [
    ['Some seats with power outlet', '部分座位提供電源插座'],
    ['Some seats with USB outlets', '部分座位提供 USB 插座'],
    ['Some seats with power & USB outlets', '部分座位提供電源與 USB 插座'],
    ['In-seat power and USB outlet', '座椅電源與 USB 插座'],
    ['Power & USB outlets', '座椅電源與 USB 插座'],
    ['USB outlet', '座椅 USB 插座'],
  ]) {
    assert.equal(serviceText(text), expected);
    for (const value of [text, expected]) assert.deepEqual(serviceKinds(value), ['power']);
  }
});

it('distinguishes seat types and recognizes their icons before and after translation', () => {
  for (const [text, expected] of [
    ['Extra reclining seat', '加大傾斜座椅'],
    ['Angled flat seat', '斜躺平座椅'],
    ['Standard recliner seat', '標準可後傾座椅'],
    ['Lie-flat seat', '可平躺座椅'],
  ]) {
    assert.equal(serviceText(text), expected);
    for (const value of [text, expected]) assert.deepEqual(serviceKinds(value), ['seat']);
  }
});

it('keeps common amenities on each detail row and separates offer-only terms', () => {
  const { flights, shared } = segmentServices({
    extensions: ['No refunds', 'Free Wi-Fi'],
    segments: [
      { flightNumber: 'A', extensions: ['Free Wi-Fi', 'In-seat USB outlet'], legroom: '31 in' },
      { flightNumber: 'B', extensions: ['USB outlet'], legroom: '31 in' },
    ],
    layovers: [],
  });
  assert.deepEqual(flights.map((items) => items.map((item) => item.text)), [
    ['椅距 31 英吋', '座椅 USB 插座', '免費 Wi-Fi'],
    ['椅距 31 英吋', '座椅 USB 插座'],
  ]);
  assert.deepEqual(shared.map((item) => item.text), ['不可退票']);
});

it('groups identical translated services and legroom in the compact preview', () => {
  const { shared, flights } = servicesByFlight({
    extensions: ['Free Wi-Fi'],
    segments: [
      { flightNumber: 'A', extensions: ['Free Wi-Fi'], legroom: '31 in' },
      { flightNumber: 'B', extensions: ['Free Wi-Fi', 'Live TV'], legroom: '31 in' },
    ],
    layovers: [],
  });
  assert.deepEqual(shared.map((item) => item.text), ['椅距 31 英吋', '免費 Wi-Fi']);
  assert.deepEqual(flights.map((items) => items.map((item) => item.text)), [[], ['直播電視']]);
});
