# 밤비 라멘

비 오는 겨울밤, 골목 끝 라멘 포장마차를 찾아가는 3D 온라인 게임입니다. 입김을 불며 젖은 골목을 걸어 들어가 자리에 앉고, 나무 메뉴판에서 라멘을 골라 주문하고, 사장님이 내준 한 그릇을 다섯 입에 비웁니다. 같은 방에 접속한 손님은 같은 포장마차에 앉아 서로 먹는 모습을 보고 인사를 나눕니다.

## 실행

Node.js 22.12 이상이 필요합니다.

```sh
npm ci
npm run dev
```

터미널에 나오는 Local 주소를 브라우저에서 여세요. 같은 Wi-Fi의 다른 기기는 Network 주소로 들어옵니다. 주소 끝에 `?room=이름`을 붙이면 그 이름의 방에 들어갑니다. 이름은 한글이든 영문이든 됩니다. 영문 소문자, 숫자, 하이픈 24자까지는 그대로 방 이름이 되고, 그 밖의 이름은 이름에서 만든 방 코드로 바뀌어 같은 이름을 넣은 사람끼리 만납니다. 화면 위 **초대 링크** 버튼이 지금 방의 주소를 복사합니다. 서버에 연결하지 못하면 혼자 있는 방으로 바뀌어 끝까지 플레이할 수 있습니다.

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
| 인사하기 | 위쪽 인사 버튼 | 위쪽 인사 버튼 |
| 소리 켜고 끄기 | M | 위쪽 스피커 버튼 |

화질은 기기에 맞춰 자동으로 정해지고 위쪽 **화질** 버튼으로 낮음, 보통, 높음을 고를 수 있습니다. `?quality=low` 처럼 주소로도 정할 수 있습니다. 식사 중에 바꾸면 해상도, 그림자, 등불 수는 바로 바뀌고 비와 김, 표면의 결은 다음 방문부터 바뀝니다. 휴대폰을 세로로 들면 옆자리가 화면에 들어오지 않아서, 옆 손님이 라멘을 받거나 첫 입을 먹거나 인사하면 화면이 잠깐 그쪽으로 돌아갑니다.

## 빌드와 배포

```sh
npm run build
npm start
```

기본 주소는 `http://localhost:4173`입니다. 서버 하나가 웹 파일과 `/room` WebSocket을 함께 처리합니다. 역방향 프록시 뒤에 둘 때는 `/room`의 WebSocket 업그레이드를 넘겨 주세요. 웹 파일과 방 서버를 다른 호스트에 둘 때는 주소에 `?server=wss://방서버/room`을 붙여 방 서버를 가리킵니다. 로그인과 데이터베이스는 없습니다.

역방향 프록시는 손님 주소를 `X-Forwarded-For`나 `CF-Connecting-IP`로 넘겨 주세요. 넘겨 주지 않으면 주소별 한도 대신 서버 전체 한도만 적용됩니다.

친구를 밖에서 초대하려면 `npm run online`을 쓰세요. 서버와 cloudflared 터널을 함께 띄우고 초대 링크를 보여 줍니다(`--room=<코드>`, `--port=<번호>`, `--no-tunnel`, `--wait=<초>`, cloudflared 위치는 `CLOUDFLARED`). 서버 설정은 환경 변수로 바꿉니다: `PORT`(기본 4173), `HOST`, `STATIC_DIR`(기본 dist), `ROOM_RULES`(규칙 JSON, 예: `{"cookMs":4000}`), `ROOM_GRACE_MS`(기본 20000), `MAX_SOCKETS`(기본 300), `MAX_SOCKETS_PER_ADDRESS`(기본 24). 상태 확인은 `/healthz`입니다.

서버에 올릴 때는 `npm run deploy -- <ssh 호스트>`를 씁니다. HEAD 커밋을 서버로 보내 Docker 이미지를 만들고 `bambi-ramen` 컨테이너를 바꿔 끼운 뒤 `/healthz`가 답할 때까지 기다립니다. 컨테이너는 서버 안쪽 `127.0.0.1:4173`에만 열리므로 HTTPS는 앞단 프록시가 맡습니다. 떠 있는 서버는 `RAMEN_URL=https://주소 npm run test:browser`로 세 브라우저 방문 테스트를 그대로 돌려 확인할 수 있습니다.

`npm run build`는 `shared/contract.json`에 적힌 모델 여덟 개가 `public/models/`에 모두 있어야 성공합니다. 하나라도 없으면 빠진 파일 이름을 대고 멈춥니다. 모델 옆에 `guest_a_low.glb`처럼 `_low`가 붙은 파일이 있으면 낮은 화질과 휴대폰에서 그 파일을 대신 내려받습니다. 빌드 끝에 `scripts/compress.mjs`가 `dist`의 html, js, css, svg, json 옆에 `.br`과 `.gz` 압축본을 만들어 두고 서버가 그것을 보냅니다.

## 광고 TV

사장님 뒤 벽 오른쪽 선반에 나무 상자 브라운관 TV가 놓여 있고 광고 그림을 돌려 가며 보여 줍니다. 4:3 그림(1440x1080 권장)을 `public/ads/`에 넣으면 됩니다. 다른 비율의 그림은 가운데를 기준으로 화면을 꽉 채우도록 잘립니다. png, jpg, webp, avif를 쓸 수 있고 파일 이름순이 재생 순서이며 한 장에 8초씩 보여 줍니다. 배포는 HEAD 커밋을 보내므로 그림도 커밋해야 올라갑니다. 불러오지 못한 파일은 경고만 남기고 건너뜁니다. 그림이 하나도 없으면 가게 이름이 적힌 기본 화면이 뜹니다.

재생 시간은 `src/world/adscreen.js`의 `AD_SCREEN`에서, 밝기는 `src/present/look.js`의 `AD_SCREEN_GLOW`에서 바꿉니다. TV는 포장마차 모델의 일부라서 크기와 자리는 `tools/blender/yatai/parts_kitchen.py`의 `television`에서 바꾸고 `npm run assets:yatai`로 다시 만듭니다. 같은 방 손님은 시계 기준으로 같은 순간에 같은 광고를 봅니다. 목록은 빌드 때 정해지므로 그림을 더하거나 빼면 다시 빌드하세요.

## 모델과 소리

모델은 Blender 스크립트로 만듭니다. `npm run assets`가 네 스크립트를 차례로 돌리고, 스크립트마다 끝에 gltfpack으로 메시를 압축해 내려받는 크기를 절반쯤으로 줄입니다. `npm run check:assets`가 결과를 계약과 대조합니다. 저장소의 GLB는 압축된 상태이고 Blender 5.3은 그대로 읽습니다. 생성한 그림과 소리의 출처는 `assets-src/higgsfield/ASSETS.md`에, 녹음 소리의 출처는 `public/audio/ATTRIBUTION.md`에 있습니다.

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
