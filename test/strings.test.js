import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { STRINGS, matchLanguage } from '../js/strings.js';
import { TEMPO_MARKS } from '../js/tempo.js';
import { cachedFiles } from '../tools/stamp.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('모든 언어에 같은 문구가 있다', () => {
  const shape = (strings) => Object.entries(strings).map(([key, value]) => `${key}: ${typeof value}`).sort();
  for (const [code, strings] of Object.entries(STRINGS)) {
    assert.deepEqual(shape(strings), shape(STRINGS.ko), code);
    for (const [key, value] of Object.entries(strings)) assert.notEqual(value, '', `${code} ${key}`);
  }
});

test('화면과 스크립트가 쓰는 문구가 모두 있다', () => {
  const used = [...read('index.html').matchAll(/data-i18n(?:-\w+)?="([^"]+)"/g)].map(([, key]) => key);
  for (const file of readdirSync(new URL('js', root))) {
    used.push(...[...read(`js/${file}`).matchAll(/\bt\('([^']+)'/g)].map(([, key]) => key));
  }
  assert.ok(used.length > 20);
  for (const key of used) assert.ok(key in STRINGS.ko, key);
});

test('한국어와 일본어에는 모든 템포 기호의 읽는 법이 있다', () => {
  for (const code of ['ko', 'ja']) {
    assert.deepEqual(Object.keys(STRINGS[code].marks), TEMPO_MARKS.map(({ name }) => name));
  }
});

test('브라우저의 선호 순서대로 언어를 고르고, 없으면 영어로 연다', () => {
  assert.equal(matchLanguage(['ko-KR', 'en-US']), 'ko');
  assert.equal(matchLanguage(['fr-FR', 'ja', 'en']), 'ja');
  assert.equal(matchLanguage(['fr-FR', 'de']), 'en');
  assert.equal(matchLanguage([]), 'en');
});

test('언어마다 앱 이름이 맞는 manifest가 있고 오프라인용으로 저장된다', () => {
  const cached = cachedFiles(read('sw.js'));
  const base = JSON.parse(read(STRINGS.ko.manifest));
  for (const [code, { manifest, title }] of Object.entries(STRINGS)) {
    const { name, short_name, description, lang, ...rest } = JSON.parse(read(manifest));
    assert.deepEqual([name, short_name, lang], [title, title, code]);
    assert.ok(description);
    assert.deepEqual({ ...base, ...rest }, base);
    assert.ok(cached.includes(manifest), manifest);
  }
});
