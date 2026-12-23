import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPage, stamp } from '../tools/stamp.js';

test('index.html의 CSS·JS 주소가 현재 파일 내용과 맞는다', () => {
  assert.equal(readPage(), stamp(readPage()), 'node tools/stamp.js를 실행하세요');
});
