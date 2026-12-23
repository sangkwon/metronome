import assert from 'node:assert/strict';
import { test } from 'node:test';
import { METERS, TEMPO_MARKS, TapTempo, clampBpm, markForBpm, secondsPerTick, tickLevel } from '../js/tempo.js';

const meter = (id) => METERS.find((m) => m.id === id);

test('템포 기호를 고르면 그 BPM이 같은 기호로 표시된다', () => {
  for (const mark of TEMPO_MARKS) assert.equal(markForBpm(mark.bpm).name, mark.name);
});

test('BPM은 30~250의 정수로 맞춘다', () => {
  assert.equal(clampBpm(5), 30);
  assert.equal(clampBpm(999), 250);
  assert.equal(clampBpm(92.4), 92);
});

test('BPM 기준 음표에 맞는 간격으로 울린다', () => {
  assert.equal(secondsPerTick(60, meter('4/4')), 1);
  assert.equal(secondsPerTick(60, meter('2/2')), 1);
  assert.equal(secondsPerTick(60, meter('6/8')), 1 / 3);
});

test('첫 박과 기준 음표의 시작을 구분한다', () => {
  const levels = Array.from({ length: 6 }, (_, tick) => tickLevel(meter('6/8'), tick));
  assert.deepEqual(levels, ['accent', 'sub', 'sub', 'beat', 'sub', 'sub']);
});

test('탭 간격의 평균으로 BPM을 정한다', () => {
  const tap = new TapTempo();
  assert.equal(tap.tap(0), null);
  assert.equal(tap.tap(510), 118);
  tap.tap(990);
  assert.equal(tap.tap(1500), 120);
});

test('탭 속도가 확 바뀌거나 오래 쉬면 새로 잰다', () => {
  const tap = new TapTempo();
  [0, 1000, 2000].forEach((t) => tap.tap(t));
  assert.equal(tap.tap(2500), 120);
  assert.equal(tap.tap(9000), null);
  assert.equal(tap.tap(9600), 100);
});
