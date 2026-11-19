# 밤비 라멘

겨울비 내리는 수채화 골목의 3D 라멘 포장마차입니다. 같은 서버에 접속한 손님들은 골목을 함께 걷고 인사를 나눌 수 있습니다.

## 실행

Node.js 22.12 이상에서 실행하세요.

```sh
npm ci
npm run dev
```

터미널에 표시되는 Local 주소를 브라우저에서 여세요. 같은 Wi-Fi의 다른 기기에서는 Network 주소를 여세요. 방향키나 WASD로 포장마차에 다가가거나 **포장마차 들어가기**를 누르세요. 메뉴를 고르고 주문한 뒤 **한입 먹기**로 식사하세요. 왼쪽 아래 **골목 손님**을 누르면 인사를 보낼 수 있습니다.

## 빌드한 게임 실행

```sh
npm run build
npm start
```

기본 주소는 `http://localhost:4173`입니다. 서버가 웹 파일과 `/room` WebSocket 연결을 함께 처리합니다. 역방향 프록시를 사용하면 `/room`의 WebSocket 업그레이드를 전달하세요. 게임에는 로그인이나 데이터베이스가 필요하지 않습니다.

## 검증

```sh
npm test
npx playwright install chromium
npm run build
npm run test:browser
```

브라우저 테스트는 두 개의 독립된 브라우저 세션으로 세 메뉴의 전체 식사 흐름과 모바일 조작, 인사 전달, 접속 종료를 확인합니다.
