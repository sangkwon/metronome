import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { cachedFiles, stampedFiles } from '../tools/stamp.js';

const root = new URL('../', import.meta.url);

test('CSS·JS 주소와 서비스 워커 버전이 현재 파일 내용과 맞는다', () => {
  for (const [file, content] of Object.entries(stampedFiles())) {
    assert.equal(readFileSync(new URL(file, root), 'utf8'), content, 'node tools/stamp.js를 실행하세요');
  }
});

test('화면에 쓰는 파일이 모두 오프라인용으로 저장된다', () => {
  const cached = cachedFiles(readFileSync(new URL('sw.js', root), 'utf8'));
  for (const folder of ['css', 'js', 'assets']) {
    for (const name of readdirSync(new URL(folder, root))) {
      if (!name.endsWith('.txt')) assert.ok(cached.includes(`${folder}/${name}`), `${folder}/${name}`);
    }
  }
});
