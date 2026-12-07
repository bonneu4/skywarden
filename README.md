# 하늘지기

교회 행정 프로그램입니다. 교적, 심방, 재정, 출석, 영수증, 대시보드를 한곳에서 다룹니다.

- 데이터는 `.sky` 파일 하나에 저장됩니다. 곁 파일을 만들지 않습니다.
- 네트워크를 쓰지 않습니다. 외부 요청이 없습니다.
- Electron과 SQLite(better-sqlite3)로 만들었습니다. 프레임워크와 차트 라이브러리는 쓰지 않습니다.

## 실행

```
npm install
npm start
```

better-sqlite3가 Electron과 맞지 않는다는 오류가 나면 다시 빌드합니다.

```
npm run rebuild
```

## 설치 파일 만들기

```
npm run dist:win     # Windows
npm run dist:mac     # macOS
npm run dist:linux   # Linux
```

## 데이터 주의

`.sky` 파일에는 성도와 재정 정보가 들어 있습니다. 저장소에 올리지 마세요(`.gitignore`에 `*.sky`가 있습니다). 시험할 때는 가짜 데이터를 쓰세요.

## 구조

작업 규칙과 층별 구조는 [CLAUDE.md](CLAUDE.md)에 있습니다.

## 라이선스

[MIT](LICENSE). 번들된 Pretendard 글꼴의 라이선스는 `assets/fonts/LICENSE.txt`를 따릅니다.
