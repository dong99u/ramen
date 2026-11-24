# awesome-gamedev-agent-skills (vendored)

`.claude/skills/` 안의 게임 개발 스킬 80개(라우터 1개 + 스킬 79개)는
[gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)를
그대로 복사한 것이다. 파일 내용은 고치지 않았다.

- 원본 커밋: `c6ca6c41c839b68319ffc08430b99ab768debc32` (2026-11-12)
- 라이선스: Apache-2.0, Copyright 2026 Abhishek Barali and the awesome-gamedev-agent-skills contributors
  (`LICENSE`, `NOTICE` 참고)

## 왜 복사했나
Claude Code 클라우드 스레드는 저장소의 `.claude/skills/`는 읽지만, 플러그인 마켓플레이스는 설치하지 않는다.
그래서 플러그인 대신 파일을 직접 넣었다. 명령 이름은 `/gamedev:router`가 아니라 `/router`, `/game-feel` 같은 식이다.

## 원본과 다른 점
- 원본은 `router/`, `skills/<분류>/<이름>/` 구조인데, Claude Code는 `.claude/skills/<이름>/SKILL.md`만 찾기 때문에
  분류 폴더를 없애고 한 층으로 폈다. 그래서 `router` 스킬 본문에 나오는 `skills/godot/...` 같은 경로는
  실제로는 `.claude/skills/<이름>/`에 있다.
- 각 스킬 안의 `agents/openai.yaml`은 다른 에이전트용 메타데이터라 Claude Code는 쓰지 않는다. 원본 그대로 두었다.

## 이 게임(three.js)에 특히 맞는 스킬
`threejs-scene-setup`, `threejs-gltf-loading`, `threejs-materials-lighting`, `game-feel`, `game-ui-ux`,
`camera-systems`, `input-systems`, `audio-design`, `performance-optimization`, `create-game-assets`,
`level-design`, `save-systems`, `game-docs`, `prototype-fast`, `itch-publish`.

## 업데이트하는 법
```sh
git clone --depth 1 https://github.com/gamedev-skills/awesome-gamedev-agent-skills.git /tmp/gd
S=/tmp/gd
for d in $(cd $S && find . -name SKILL.md -exec dirname {} \;); do
  rm -rf ".claude/skills/$(basename $d)" && cp -a "$S/$d" ".claude/skills/$(basename $d)"
done
cp $S/LICENSE $S/NOTICE .claude/gamedev-skills/
```
업데이트 후 위의 "원본 커밋"을 새 커밋으로 바꾼다.
