import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ledText, ledWidth } from '../js/led.js';
import { noteFor } from '../js/pitch.js';

test('튜너가 표시하는 모든 음과 숫자를 LED 글자로 그릴 수 있다', () => {
  for (let midi = 21; midi <= 108; midi++) {
    const { name, octave } = noteFor(440 * 2 ** ((midi - 69) / 12));
    assert.match(ledText(`${name}${octave}`, 0, 0, 1), /^<path/);
  }
  ledText('0123456789.+−', 0, 0, 1);
});

test('가장 긴 글자도 계기판에서 옆 글자와 겹치지 않는다', () => {
  assert.ok(ledWidth('4186.0', 3.6) <= 116);
  assert.ok(ledWidth('C♯', 6.2) + 3.6 * 1.5 + ledWidth('7', 3.6) <= 104);
});
