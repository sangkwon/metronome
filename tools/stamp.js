// CSS와 JS 주소에 내용 해시를 붙인다. 배포 직후 새 HTML이 캐시된 옛 파일과 섞이는 것을 막는다.
// 사용법: node tools/stamp.js
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const page = new URL('index.html', root);

export function stamp(html) {
  return html.replace(/((?:css|js)\/[\w-]+\.(?:css|js))\?v=\w*/g, (_, path) => {
    const hash = createHash('sha256').update(readFileSync(new URL(path, root))).digest('hex');
    return `${path}?v=${hash.slice(0, 8)}`;
  });
}

export const readPage = () => readFileSync(page, 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(page, stamp(readPage()));
