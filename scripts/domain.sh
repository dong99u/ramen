#!/bin/sh
# Moves the game onto its own domain. Issues a Let's Encrypt certificate for <domain>
# and www.<domain>, serves the game on <domain>, and sends www and the old SSAFY host
# there with a 301, so links already posted keep working.
#
# Only the bambi-ramen nginx site and its certificates are touched; the server is shared.
# The site file as it was before the first run is kept as bambi-ramen.orig, and a
# rewrite that nginx -t refuses is undone.
# Run it again at any time: it rewrites the same file and certbot keeps a valid cert.
#
# The domain's A records must point at the server first, with Cloudflare's proxy off
# (DNS only): behind the proxy every guest would arrive from a Cloudflare address and
# share one guest's connection limits.
#
#   scripts/domain.sh <ssh-host> <domain>
set -eu
host="${1:?usage: scripts/domain.sh <ssh-host> <domain>}"
domain="${2:?usage: scripts/domain.sh <ssh-host> <domain>}"
old="k15f107.p.ssafy.io"
site=/etc/nginx/sites-available/bambi-ramen

ip="$(dig +short A "$old" | tail -1)"
for name in "$domain" "www.$domain"; do
  got="$(dig +short @1.1.1.1 A "$name" | tail -1)"
  if [ "$got" != "$ip" ]; then
    echo "$name 이 ${got:-아무 곳도 아닌 곳}을 가리킵니다. 서버는 $ip 입니다 (Cloudflare는 DNS only)." >&2
    exit 1
  fi
done

# The game itself, on <name> with the certificate <cert>.
game() {
  cat <<EOF
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $1;
    access_log /var/log/nginx/bambi-ramen.access.log;

    ssl_certificate /etc/letsencrypt/live/$2/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$2/privkey.pem;

    # 방 웹소켓. 서버가 X-Forwarded-For로 접속 수를 세므로 손님이 보낸 값은 버리고 실제 주소만 넘긴다.
    location = /room {
        proxy_pass http://127.0.0.1:4173;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }

    location / {
        proxy_pass http://127.0.0.1:4173;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }
}
EOF
}

# A 301 to <domain> for <name>, with the certificate <cert>.
moved() {
  cat <<EOF
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $1;
    access_log /var/log/nginx/bambi-ramen.access.log;

    ssl_certificate /etc/letsencrypt/live/$2/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$2/privkey.pem;
    return 301 https://$domain\$request_uri;
}
EOF
}

# Plain HTTP answers certbot's challenges and sends everything else to <domain>.
site() {
  cat <<EOF
# 밤비 라멘 (github.com/dong99u/ramen). dero와 무관한 개인 게임 서버다. scripts/domain.sh가 쓴다.
# 컨테이너 bambi-ramen(127.0.0.1:4173)으로 넘긴다. 다른 사이트 설정은 건드리지 않는다.
# 내리는 법: sudo rm /etc/nginx/sites-enabled/bambi-ramen && sudo nginx -t && sudo systemctl reload nginx
#            docker rm -f bambi-ramen && sudo certbot delete --cert-name $domain && sudo certbot delete --cert-name $old
server {
    listen 80;
    listen [::]:80;
    server_name $domain www.$domain $old;
    access_log /var/log/nginx/bambi-ramen.access.log;

    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$domain\$request_uri; }
}

EOF
  "$@"
}

# Writes the site from stdin, keeping the old one if nginx refuses it.
put() {
  ssh "$host" "
    set -e
    [ -e $site.orig ] || sudo cp $site $site.orig
    sudo cp $site $site.bak
    sudo tee $site >/dev/null
    if sudo nginx -t 2>/tmp/bambi-nginx-t; then
      sudo systemctl reload nginx
    else
      cat /tmp/bambi-nginx-t >&2
      sudo cp $site.bak $site
      exit 1
    fi
  "
}

# 1. The old host keeps serving the game while certbot proves <domain> over port 80.
site game "$old" "$old" | put
ssh "$host" "sudo certbot certonly --webroot -w /var/www/certbot \
  -d $domain -d www.$domain --cert-name $domain \
  --non-interactive --agree-tos --keep-until-expiring --quiet"

# 2. The game moves to <domain>; www and the old host point at it.
both() { game "$domain" "$domain"; echo; moved "www.$domain" "$domain"; echo; moved "$old" "$old"; }
site both | put

# Asked of the server directly: a resolver that looked the new name up before it existed
# can keep answering "no such host" for a while. Old nginx workers finish their requests
# for a moment after the reload, so wait for them first.
sleep 3
for url in "https://$domain/healthz" "https://www.$domain/" "https://$old/" "http://$domain/"; do
  name="${url#*://}"; name="${name%%/*}"
  port=443; case "$url" in http:*) port=80;; esac
  printf '%s → ' "$url"
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' --max-time 10 \
    --resolve "$name:$port:$ip" "$url" || echo "응답 없음"
done
echo "이제 https://$domain 에서 열립니다."
