# 찰칵 가계부

토스 캡쳐나 은행·카드 거래내역 파일(PDF·엑셀·CSV)을 가계부로 정리하는 아이폰·아이패드용 웹앱.
글자 인식과 저장은 모두 기기 안에서 하고, 기기 사이 동기화는 iCloud Drive 파일로 해요.

- 앱 주소: https://gh00stil.github.io/chalkak/
- 맨 위의 `index.html`·`manifest.webmanifest`는 빌드 결과예요. 고칠 땐 `src/`를 고치고 `node build.js`를 돌려요.

## 폴더
- `src/app.html` 화면·목록·스와이프·가져오기
- `src/parser.js` 캡쳐 글자 인식 결과 → 거래 내역
- `src/statement.js` 거래내역 파일(PDF·엑셀·CSV) → 거래 내역
- `src/plan.js` 계획·캘린더·흐름 차트·가계부 목록·테마·아이콘·iCloud 동기화
- `src/icons.html` 앱 아이콘 원본 (PNG는 `icons/`)
- `ocr/` 한국어 글자 인식 엔진(tesseract.js) 파일, `lib/` 엑셀·PDF 읽기 라이브러리

## 빌드와 배포
```
node build.js      # index.html 을 다시 만들어요 → 커밋해서 main에 올리면 1~2분 뒤 반영
./deploy.sh        # (선택) 같은 앱을 gh-pages 브랜치에도 올려요
```
