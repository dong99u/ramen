# pstack (vendored)

이 폴더와 `.claude/skills/`, `.claude/agents/`, `.claude/docs/`의 pstack 파일은
[cursor/plugins](https://github.com/cursor/plugins)의 `harness/pstack/claude-code`를 그대로 복사한 것이다.

- 원본 커밋: `005d8f6e8ec057b738adcd08a08b30db0478402d` (pstack 0.15.46)
- 라이선스: MIT, Copyright (c) 2026 Lauren Tan (`LICENSE` 참고)

## 왜 복사했나
Claude Code 클라우드 스레드는 저장소의 `.claude/skills/`, `.claude/agents/`는 읽지만,
`.claude/settings.json`으로 선언한 플러그인 마켓플레이스는 설치하지 않는다.
그래서 플러그인 대신 파일을 직접 넣었다. 명령 이름은 `/pstack:poteto-mode`가 아니라 `/poteto-mode`다.

## 업데이트하는 법
```sh
git clone --depth 1 https://github.com/cursor/plugins.git /tmp/cp
S=/tmp/cp/harness/pstack/claude-code
cp -a $S/skills/. .claude/skills/ && cp -a $S/agents/. .claude/agents/ && cp -a $S/docs/. .claude/docs/
```
