// CSS와 JS 주소에 내용 해시를 붙이고 서비스 워커의 버전을 갱신한다.
// 배포 직후 새 HTML이 캐시된 옛 파일과 섞이는 것을 막는다.
// 사용법: node tools/stamp.js
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const hash = (...contents) => {
  const digest = createHash('sha256');
  contents.forEach((content) => digest.update(content));
  return digest.digest('hex').slice(0, 8);
};

const stampLinks = (text) =>
  text.replace(/((?:css|js)\/[\w-]+\.(?:css|js))\?v=\w*/g, (_, path) => `${path}?v=${hash(read(path))}`);

export function cachedFiles(worker) {
  const list = worker.match(/const FILES = \[(.*?)\];/s)[1];
  return [...list.matchAll(/'(.+?)'/g)].map(([, file]) => file.replace(/\?.*/, ''));
}

// 고쳐야 할 파일의 이름과 새 내용
export function stampedFiles() {
  const page = stampLinks(read('index.html').toString());
  const worker = stampLinks(read('sw.js').toString());
  const contents = cachedFiles(worker).map((file) => (file === './' ? page : read(file)));
  const unversioned = worker.replace(/const VERSION = '\w*'/, "const VERSION = ''");
  const version = hash(unversioned, ...contents);
  return {
    'index.html': page,
    'sw.js': worker.replace(/const VERSION = '\w*'/, `const VERSION = '${version}'`),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [file, content] of Object.entries(stampedFiles())) writeFileSync(new URL(file, root), content);
}
