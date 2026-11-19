# 밤비 라멘

비 오는 겨울밤, 골목 끝 라멘 포장마차를 찾아가는 3D 온라인 게임입니다. 입김을 불며 젖은 골목을 걸어 들어가 자리에 앉고, 나무 메뉴판에서 라멘을 골라 주문하고, 사장님이 내준 한 그릇을 다섯 입에 비웁니다. 같은 방에 접속한 손님은 같은 포장마차에 앉아 서로 먹는 모습을 보고 인사를 나눕니다.

## 실행

Node.js 22.12 이상이 필요합니다.

```sh
npm ci
npm run dev
```

터미널에 나오는 Local 주소를 브라우저에서 여세요. 같은 Wi-Fi의 다른 기기는 Network 주소로 들어옵니다. 주소 끝에 `?room=이름`을 붙이면 그 이름의 방에 들어가고, 화면 위 **초대 링크** 버튼이 지금 방의 주소를 복사합니다. 서버에 연결하지 못하면 혼자 있는 방으로 바뀌어 끝까지 플레이할 수 있습니다.

## 조작

| 할 일 | 키보드 | 터치 |
| --- | --- | --- |
| 걷기 | WASD, 방향키 | 왼쪽 아래 조이스틱, 바닥 누르기 |
| 둘러보기 | 마우스 끌기 | 화면 끌기 |
| 포장마차로 걸어가기 | F | 아래 버튼 |
| 앉기 / 일어서기 | E / X | 아래 버튼, 빈 의자 누르기 |
| 라멘 고르기 | ← → | 메뉴판 누르기, ◀ ▶ |
| 주문, 한 그릇 더 | Enter | 아래 버튼 |
| 한입 먹기 | Space | 아래 버튼, 그릇 누르기 |
| 옆자리 보기 | Q | 아래 버튼 |
| 소리 켜고 끄기 | M | 위쪽 스피커 버튼 |

화질은 기기에 맞춰 자동으로 정해지고 위쪽 **화질** 버튼으로 낮음, 보통, 높음을 고를 수 있습니다. `?quality=low` 처럼 주소로도 정할 수 있습니다.

## 빌드와 배포

```sh
npm run build
npm start
```

기본 주소는 `http://localhost:4173`입니다. 서버 하나가 웹 파일과 `/room` WebSocket을 함께 처리합니다. 역방향 프록시 뒤에 둘 때는 `/room`의 WebSocket 업그레이드를 넘겨 주세요. 로그인과 데이터베이스는 없습니다.

`npm run build`는 `shared/contract.json`에 적힌 모델 여덟 개가 `public/models/`에 모두 있어야 성공합니다. 하나라도 없으면 빠진 파일 이름을 대고 멈춥니다.

## 모델과 소리

모델은 Blender 스크립트로 만듭니다. `npm run assets`가 네 스크립트를 차례로 돌리고 `npm run check:assets`가 결과를 계약과 대조합니다. 소리 파일과 출처는 `public/ASSETS.md`에 있습니다.

## 검증

```sh
npm test
npx playwright install chromium
npm run build
npm run test:browser
```

`npm test`는 방 규칙, 프로토콜, 서버, 방 클라이언트와 화면 표 (`src/present/tables.js`)를 Node에서 검사합니다. `npm run test:browser`는 빌드한 게임과 서버를 띄워 데스크톱 브라우저 둘과 휴대폰 크기 브라우저 하나를 같은 방에 넣고, 걷기, 앉기, 메뉴판 주문, 조리와 서빙, 다섯 입 식사, 인사, 일어서기, 퇴장을 끝까지 확인한 뒤 `test-results/`에 화면을 남깁니다. macOS에서는 실제 GPU로, 그 밖에서는 소프트웨어 렌더러로 돕니다(`RAMEN_GL=gpu|swiftshader`).

`npm run shots`는 같은 빌드로 방문 전체를 1440x900 데스크톱과 390x844 휴대폰에서 혼자, 그리고 세 손님이 한 방에서 플레이하며 단계마다 화면을 `test-results/shots/`에 남기고, 화질 단계별 드로콜, 삼각형 수, 프레임 시간을 표로 찍습니다. `node scripts/shots.mjs tour-phone-low`처럼 한 단계만 네 군데에서 빠르게 볼 수도 있습니다.

## 코드 길잡이

- `shared/` 방 규칙과 계약. 서버와 클라이언트가 같이 씁니다.
- `src/game.js` 방 스냅숏과 이벤트를 받아 화면 전체를 그립니다. 내 손님과 다른 손님은 같은 `src/actors/guest.js`로 그립니다.
- `src/present/tables.js` 방 상태가 화면에서 무엇이 되는지 정한 표. `src/present/look.js`는 노출, 블룸, 조명, 김의 밝기를 한곳에 모은 값입니다.
- `src/camera/director.js` 카메라를 움직이는 유일한 곳.
- `window.__game` 테스트와 디버깅용 창구(`src/debug.js`).
