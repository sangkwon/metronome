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
- 단축키: 스페이스(시작·일시정지·이어서), Esc(정지), T(탭)

## 개발

ES 모듈을 쓰므로 파일을 직접 열지 말고 정적 서버로 엽니다.

```
python3 -m http.server
node --test
```

CSS나 JS를 고친 뒤에는 `node tools/stamp.js`를 실행합니다. 주소에 내용 해시를 붙여 방문자의 브라우저에 옛 파일이 섞이지 않게 합니다.

`main`에 푸시하면 배포됩니다. 숫자 글꼴 Bodoni Moda는 SIL Open Font License를 따릅니다(`assets/bodoni-moda-LICENSE.txt`).
