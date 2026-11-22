# 밤비 라멘 릴스·쇼츠 대본 (1차)

참고 이미지: `marketing/refs/*.jpg` (실제 게임 화면, 1080×1920, 버튼 없음). Higgsfield에서는 **이미지→영상(image-to-video)** 으로 만들고, 아래 프롬프트는 영어로 넣습니다. 게임 그림체를 지키려고 모든 프롬프트에 같은 꼬리말을 붙입니다.

> 공통 꼬리말: `Stylized 3D game render, keep the characters, outfits, lighting and art style exactly as in the reference image. Vertical 9:16. No new characters, no text, no logos.`

## 조사에서 가져온 원칙

- **첫 프레임부터 장면 한가운데에서 시작하고, 첫 프레임에 후킹 문구를 띄웁니다.** 로딩 화면이나 로고는 넣지 않습니다. 반응이 컸던 인디게임 릴스의 63%가 후킹을 화면 글자로 넣었고, 9~12단어 길이가 가장 멀리 퍼졌습니다 ([Aubrium, 600여 개 분석](https://aubrium.com/blog/best-hooks-for-indie-game-dev-reels)).
- **가장 흔하게 통한 후킹은 궁금증 유발(31%)입니다.** 예: "You have to sound and act like an animal to survive."는 팔로워 3.1천 명 계정에서 1,100만 회가 나왔습니다. 가장 멀리 퍼진 것은 POV 후킹(팔로워 대비 79배)이지만 사례 수가 적습니다.
- **요즘 많이 보이는 흐름은 친구끼리 하는 난장판 협동 게임과, 한 줄로 설명되는 게임입니다.** halfbraindev의 협동 낚시 난장판 영상이 33만 회, Drink the Ocean이 30만 회, "someone has to clean earth"가 14만 회가 나왔습니다.
- **같은 영상으로 첫 2초만 세 가지로 만들어 시험합니다.** 결과를 먼저, 문제를 먼저, 반응을 먼저 보여 주는 식입니다 ([Agito](https://agitocorporation.com/blog/short-form-hook-engineering-for-tiktok-and-shorts-the-first-3-seconds-of-gameplay-video/)). 게임 클립은 TikTok보다 YouTube Shorts에서 더 멀리 퍼지는 경향이 있었으니, 같은 영상을 세 곳에 모두 올립니다.
- **게임에 있는 것만 보여 줍니다.** 국자, 별, 토핑 뺏기, 이르기, 날씨 변화는 모두 실제로 있는 기능입니다. AI는 카메라 움직임과 동작을 부드럽게 만드는 데만 씁니다.

---

## A. 국자 (궁금증 유발) · 12초

**후킹 문구 (첫 프레임)**
- KO: `라멘 받고 40초 동안 안 먹으면 생기는 일`
- EN: `What happens if you don't touch your ramen for 40 seconds`

**내레이션 (0-2.5초, 후킹만, 장난스럽게)**
- KO: "라멘 받고 사십 초 동안 안 먹으면, 무슨 일이 생길까요?"
- EN: "What happens if you don't touch your ramen for forty seconds?"
- 이후에는 내레이션 없이 사장님 목소리와 국자 소리만 둡니다.

| 시간 | 참고 이미지 | 화면 | Higgsfield 프롬프트 | 글자·소리 |
|---|---|---|---|---|
| 0-2초 | `topping-stolen.jpg` (김 나는 그릇 클로즈업) | 김이 오르는 라멘 | `Slow push-in on a steaming bowl of ramen on a wooden counter, steam curling up, warm lantern light, rain falling softly in the background.` | 후킹 문구 + 우측 상단 타이머 `0:37` |
| 2-4초 | `bowl.jpg` | 손님이 그릇을 외면하고 딴청 | `The woman in the cream quilted jacket and green scarf sits at the ramen counter beside her steaming bowl, looks away from it, swings her feet and glances around casually, ignoring the ramen. Subtle idle motion, lanterns sway gently.` | 타이머 `0:38 → 0:40`, 째깍 소리 |
| 4-7초 | `ladle-on-neighbour.jpg` | 사장님이 몸을 숙여 국자로 두 번 콩콩 | `The ramen cart owner with a white headband leans in and taps her head twice with a ladle, comedic and gentle, she flinches each time. Camera stays still.` | 사장님 목소리 `owner-eat-up.mp3`, 국자 소리 `ladle-rap.mp3` ×2 |
| 7-9초 | `ladle-own-view.jpg` | 1인칭 시점, 국자가 내 머리로 | `First-person view at the counter, the owner's ladle comes down from the top of the frame onto the camera twice, small camera shake on each hit, steam rising from the bowl.` | 국자 소리 ×2, 글자 `나도 맞음` |
| 9-12초 | `alley-rain.jpg` | 비 오는 골목, 멀리 포장마차 불빛 | `Slow dolly forward down a rainy alley toward a glowing ramen cart, string lights swaying, puddles rippling.` | `비 오는 겨울밤 라멘 포장마차` / `브라우저에서 바로 · bambiramen.com` |

**첫 2초 세 가지 버전**
1. 결과 먼저: 국자에 맞는 순간(4-5초 장면)으로 시작하고, 글자는 `이 포장마차 사장님은 라멘 식으면 때림`.
2. 문제 먼저: 위 표 그대로 타이머로 시작합니다.
3. 반응 먼저: 1인칭으로 맞는 장면으로 시작하고, 글자는 `라멘 안 먹고 버티기 도전`.

---

## B. 토핑 도둑 (친구끼리 난장판) · 14초

**후킹 문구**
- KO: `옆자리 친구 차슈 몰래 뺏어 먹으면 벌어지는 일`
- EN: `I stole my friend's chashu at the ramen cart. Bad idea.`

**내레이션 (0-3초, 후킹만, 몰래 속삭이듯)**
- KO: "옆자리 친구 차슈, 몰래 하나만 뺏어 먹으면…"
- EN: "I stole my friend's chashu at the ramen cart. Bad idea."
- 이후에는 내레이션 없이 효과음, 사장님 목소리, 국자 소리만 둡니다.

| 시간 | 참고 이미지 | 화면 | Higgsfield 프롬프트 | 글자·소리 |
|---|---|---|---|---|
| 0-3초 | `stealing-own-view.jpg` | 옆자리 친구를 슬쩍 보는 시점 | `Point of view from the next stool, glancing sideways at the woman eating ramen, slight sneaky camera lean toward her bowl.` | 후킹 문구 |
| 3-6초 | `topping-stolen.jpg` | 그릇에서 차슈 한 조각이 사라짐 | `Close-up of the ramen bowl, a pair of chopsticks quickly reaches in from the side and snatches one slice of chashu, broth ripples.` | `슥` 효과음, 글자 `냠` |
| 6-8초 | 실제 게임 화면 녹화 (이르기 버튼이 뜨는 장면) | 친구 화면에 `사장님한테 이르기` | (AI 없이 실제 화면을 씀) | 글자 `친구 화면에 뜬 것` |
| 8-12초 | `thief-rapped.jpg` | 사장님이 도둑 머리를 국자로 콩콩 | `The owner with the white headband leans over and taps the boy in the yellow beanie on the head twice with a ladle, the boy winces, the woman next to him smiles.` | `owner-hands-off.mp3`(남의 그릇에 손대면 안 돼요!), 국자 소리 ×2 |
| 12-14초 | `neighbours-at-counter.jpg` | 둘이 나란히 앉은 장면 | `Two guests sit side by side at the counter in the rain, warm lantern glow, gentle steam.` | `도망가도 다시 앉으면 맞음` / `같이 갈 친구 태그 · bambiramen.com` |

**첫 2초 세 가지 버전**
1. 결과 먼저: 도둑이 국자에 맞는 장면으로 시작하고, 글자는 `토핑 뺏어 먹다 사장님한테 맞음`.
2. 문제 먼저: 위 표 그대로 슬쩍 보는 시점으로 시작합니다.
3. 반응 먼저: 친구 화면에 이르기 버튼이 뜨는 장면으로 시작하고, 글자는 `친구가 내 토핑을 훔쳤다. 이를까?`.

---

## C. POV 비 오는 밤 (분위기, ASMR) · 15초

**후킹 문구**
- KO: `POV: 퇴근길, 비 오는 겨울밤 골목 끝 라멘 포장마차`
- EN: `POV: a rainy winter night, a ramen cart at the end of the alley`

**내레이션 (전체, 차분한 1인칭, 빗소리 위로 낮게)**
| 시간 | KO | EN |
|---|---|---|
| 0-3초 | 퇴근길, 비 오는 겨울밤. | A rainy winter night, on the way home. |
| 3-6초 | 골목 끝에 라멘 포장마차가 있어요. | There's a ramen cart at the end of the alley. |
| 6-9초 | 옆자리엔 모르는 사람이 앉아 있는데, | A stranger sits on the next stool, |
| 9-12초 | 이 사람, 지금 같이 접속한 진짜 사람이에요. | and they're a real person, playing right now. |
| 12-15초 | 밤비 라멘. 브라우저에서 바로 들어와요. | Bambi Ramen. Right in your browser. |

| 시간 | 참고 이미지 | 화면 | Higgsfield 프롬프트 | 글자·소리 |
|---|---|---|---|---|
| 0-3초 | `alley-rain.jpg` | 빗속 골목 | `Slow dolly forward through heavy rain down a narrow alley, string lights glowing, wet stones reflecting warm light.` | 후킹 문구, 빗소리 `rain.mp3` |
| 3-6초 | `walking-in.jpg` | 걸어 들어가는 뒷모습 | `The person in the beanie walks toward the ramen cart, footsteps splashing in shallow puddles, breath fogging in the cold air.` | 발소리, 빗소리 |
| 6-9초 | `neighbours-at-counter.jpg` | 모르는 사람 옆에 앉음 | `Seated at the counter beside a stranger, she turns her head slightly toward the camera and smiles, lanterns sway.` | 글자 `옆자리는 모르는 사람` |
| 9-12초 | `bowl.jpg` | 김 나는 라멘 | `Steam rises from a bowl of miso ramen with corn and butter, gentle camera drift, cozy warm light.` | 글자 `근데 진짜 사람임` |
| 12-15초 | `alley-snow.jpg` | 비가 눈으로 바뀐 골목 | `Rain slowly turns into snow over the alley, snowflakes drifting, snow settling on the ground.` | `12분마다 비, 진눈깨비, 눈` / `브라우저에서 바로 · bambiramen.com` |

**첫 2초 세 가지 버전**
1. 결과 먼저: 눈 내리는 골목으로 시작하고, 글자는 `모르는 사람이랑 같이 라멘 먹는 게임`.
2. 문제 먼저: `혼밥하기 싫은 밤` + 빗속 골목.
3. 반응 먼저: 옆자리 손님이 웃는 장면으로 시작하고, 글자는 `옆자리 손님이 진짜 사람이라면`.

---

## 소리 파일 (게임 실제 소리, `public/audio/`)

- `owner-eat-up.mp3`: 식기 전에 얼른 드세요!
- `owner-hands-off.mp3`: 남의 그릇에 손대면 안 돼요!
- `ladle-rap.mp3`: 국자로 머리를 치는 소리
- `rain.mp3`: 빗소리
- 피아노 음악(`music-*.mp3`)은 PeriTune의 곡이고 CC BY 4.0입니다. 쓰면 설명란에 `Music: PeriTune (CC BY 4.0)`을 적어야 합니다.
