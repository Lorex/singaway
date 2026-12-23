import assert from 'node:assert/strict';
import { it } from 'node:test';
import { flightServices, serviceKinds, serviceText, terminalLabel } from './flightServices';

it('distinguishes streaming on a personal device from on-demand video and live TV', () => {
  for (const [raw, label, kind] of [
    ['Stream media to your device', '自備裝置串流影音', 'stream'],
    ['On-demand video', '隨選影音', 'video'],
    ['Wi-Fi', 'Wi-Fi（費用 N/A）', 'wifi'],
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

it('shows terminals only from supplied values', () => {
  assert.equal(terminalLabel('Terminal 1'), 'T1');
  assert.equal(terminalLabel('T2'), 'T2');
  assert.equal(terminalLabel('I'), 'I');
  assert.equal(terminalLabel(undefined), 'N/A');
});
