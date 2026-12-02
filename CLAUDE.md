# 작업 방침

- 코드 수정이 끝나면 사용자에게 확인받지 않고 바로 `git add` → `commit` → `push origin main`까지 진행한다. GitHub main에 push되면 Vercel이 자동으로 프로덕션에 배포한다.
- 단, 아래의 경우는 예외로 먼저 사용자에게 확인한다: 큰 리팩터링/파일 삭제처럼 되돌리기 번거로운 변경, lint/build 에러가 있는 상태, 또는 사용자가 명시적으로 "아직 push하지 마"라고 한 경우.
- 백엔드(`aspir73/jd-times-backend`)도 함께 바꾸는 작업이면 백엔드를 먼저 배포한 뒤 프론트엔드를 push한다. push 전에 `git fetch origin main`으로 최신 상태를 병합한다.
- 이 저장소는 PUBLIC이다 — 비밀값, 개인 이메일 같은 정보는 코드·커밋·이 파일에 쓰지 않는다. `public/__qa-login.html`은 절대 커밋하지 않는다.
- `next dev`가 이 파일 끝에 자동으로 넣는 nextjs-agent-rules 블록은 커밋하지 않는다.

## 세션 인계 (PC ↔ 클라우드)
- 작업 상태·결정 이유·남은 일은 백엔드 저장소의 `docs/HANDOFF.md`(https://github.com/aspir73/jd-times-backend/blob/main/docs/HANDOFF.md)에 모아 둔다. 세션을 시작하면 먼저 읽고, 의미 있는 작업을 마치면 거기에 갱신한다(백엔드 저장소가 세션에 없으면 사용자에게 알린다).

## 클라우드 세션(모바일 앱 / claude.ai/code)에서 작업할 때
- Vercel 배포는 main push만으로 되므로 클라우드에서도 그대로 진행한다. 배포 결과는 `gh api repos/aspir73/jd-times-frontend/commits/<sha>/status`로 확인한다.
- 이 버전의 Next.js는 학습 데이터와 API·규칙이 다를 수 있다. 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 관련 문서를 확인하고, push 전에 `npm run build`가 통과하는지 확인한다.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
