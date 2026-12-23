# metronome

악기 연습용 메트로놈 웹앱입니다. 서버와 빌드 과정 없이 GitHub Pages로 동작하는 정적 사이트입니다.

https://sangkwon.github.io/metronome/

## 동작 기준

- BPM은 30~250이고, 기준 음표는 박자에 따라 다릅니다.
  - 2/4, 3/4, 4/4, 5/4: 4분음표
  - 2/2: 2분음표
  - 6/8, 9/8, 12/8: 점4분음표 (소리는 8분음표마다 남)
- 일시정지 후 이어서 하면 다음 박부터 울리고, 정지하면 마디 수가 0으로 돌아갑니다.
- 재생 중에 박자를 바꾸면 다음 박이 새 박자의 첫 박이 됩니다.
- 크롬·엣지·사파리에서 앱으로 설치할 수 있고, 한 번 연 뒤에는 인터넷 없이도 열립니다.
- 단축키: 스페이스(시작·일시정지·이어서), Esc(정지), T(탭), 위·아래 화살표(BPM 1씩 빠르게·느리게)

## 개발

```
npm install
npx playwright install chromium
npm start    # http://localhost:8123/metronome/
npm test     # 계산 테스트와 브라우저 테스트
```

- `test/`: 템포·박자 계산과 배포용 버전 표시
- `e2e/`: 실제 크롬에서 단축키, 입력, 재생 타이밍, 설치·오프라인 동작

`main`에 푸시하거나 풀 리퀘스트를 열면 GitHub Actions가 같은 테스트를 실행합니다. 테스트가 실패해도 배포는 막지 않습니다.

파일을 고친 뒤에는 `node tools/stamp.js`를 실행합니다. 주소에 내용 해시를 붙이고 `sw.js`의 버전을 갱신해 방문자의 브라우저에 옛 파일이 섞이지 않게 합니다. 새 파일을 추가하면 `sw.js`의 `FILES`에도 넣습니다.

`main`에 푸시하면 배포됩니다. 숫자 글꼴 Bodoni Moda는 SIL Open Font License를 따릅니다(`assets/bodoni-moda-LICENSE.txt`).
