#!/bin/sh
# Builds the image on a server from the HEAD commit and swaps the running container.
# The container listens on the server's loopback only; a reverse proxy in front adds HTTPS.
# The alley's memory (tonight's bowls, each cart's stack) lives in the named volume
# bambi-ramen-data and so outlives the swap; the old container is stopped, not killed,
# so that it writes its last changes first. Settings that are secrets (ADMIN_TOKEN) are read
# from ~/bambi-ramen.env on the server when that file is there, and never leave it.
#
#   scripts/deploy.sh <ssh-host> [port]
set -eu
host="${1:?usage: scripts/deploy.sh <ssh-host> [port]}"
port="${2:-4173}"
sha="$(git rev-parse --short HEAD)"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "커밋하지 않은 변경이 있습니다. 배포는 HEAD 커밋($sha)만 올립니다." >&2
  exit 1
fi

git fetch --no-tags origin main
if ! git diff --quiet HEAD FETCH_HEAD --; then
  echo "HEAD 커밋($sha)이 origin/main의 최신 소스와 다릅니다. 변경 사항을 main에 먼저 병합하고 최신 main에서 배포하세요." >&2
  exit 1
fi

git archive --format=tar HEAD | ssh "$host" "docker build -q -t bambi-ramen:$sha -"
ssh "$host" "
  docker stop -t 5 bambi-ramen >/dev/null 2>&1
  docker rm -f bambi-ramen >/dev/null 2>&1
  secrets=''
  [ -f \"\$HOME/bambi-ramen.env\" ] && secrets=\"--env-file \$HOME/bambi-ramen.env\"
  docker run -d --name bambi-ramen --restart unless-stopped \$secrets \
    --memory 512m --cpus 1 --pids-limit 256 --log-opt max-size=10m --log-opt max-file=3 \
    -v bambi-ramen-data:/data \
    -p 127.0.0.1:$port:4173 bambi-ramen:$sha >/dev/null || exit 1
  for try in 1 2 3 4 5 6 7 8 9 10; do
    sleep 1
    curl -sf http://127.0.0.1:$port/healthz && echo && exit 0
  done
  docker logs --tail 20 bambi-ramen
  exit 1
"
echo "배포 완료: $host, 커밋 $sha"
