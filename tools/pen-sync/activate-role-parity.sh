#!/bin/bash
# Deploy the verified static bundles and one API overlay on the existing server.
set -euo pipefail
umask 077
cd /opt/ip_actor_platform
exec 8>releases/web-activation.lock
flock -w 30 8
tag=pen-role-parity-20261224-v1
stage="$PWD/releases/$tag"
oldweb=ip-actor-web:brand-date-range-20261224-v1
oldapi=ip-actor-backend:project-role-boundaries-20261224-v1
test "$(docker inspect -f '{{.Config.Image}}' ip-actor-platform-web-1)" = "$oldweb"
test "$(docker inspect -f '{{.Config.Image}}' ip-actor-platform-backend-1)" = "$oldapi"
mkdir "$stage"
tar xzf /tmp/pen-role-parity-20261224-v1.tgz -C "$stage"
cp -p docker-compose.override.yml "$stage/override.before.yml"
other=(ip-actor-platform-mysql-1 ip-actor-platform-redis-1 ip-actor-platform-public-collection-worker-1)
docker inspect --format '{{.Id}}' "${other[@]}" > "$stage/data.before"
docker build --network=none --build-arg BASE="$oldweb" -t "ip-actor-web:$tag" "$stage/web" > "$stage/web-build.log" 2>&1
docker build --network=none --build-arg BASE="$oldapi" -t "ip-actor-backend:$tag" "$stage/api" > "$stage/api-build.log" 2>&1
docker run --rm --network=none --entrypoint nginx "ip-actor-web:$tag" -t
docker run --rm --network=none --entrypoint python "ip-actor-backend:$tag" -c 'from app.routes.artist_entry import router; assert "/artist-entry/manage/openings" in {route.path for route in router.routes}'
cmp docker-compose.override.yml "$stage/override.before.yml"
docker run --rm -i --network=none -u 0 --entrypoint python -v "$PWD:/platform" -w /platform "$oldapi" - "$oldweb" "$oldapi" "$tag" <<'PY'
from pathlib import Path
import os, sys
p = Path("docker-compose.override.yml")
content = p.read_text()
for old, prefix in zip(sys.argv[1:3], ("ip-actor-web:", "ip-actor-backend:"), strict=True):
    assert content.count(old) == 1
    content = content.replace(old, prefix + sys.argv[3])
tmp = p.with_suffix(".pen-parity.tmp")
tmp.write_text(content)
tmp.chmod(0o600)
os.replace(tmp, p)
PY
activate() {
  docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-build --no-deps --wait --wait-timeout 150 backend web
}
rollback() {
  rc=$?
  trap - ERR
  cp -p "$stage/override.before.yml" docker-compose.override.yml
  activate
  exit "$rc"
}
trap rollback ERR
activate
origin=https://ruiyinchang.com
curl -fsS "$origin/api/ping"
for endpoint in / /h5/; do
  curl -fsS -H 'Cache-Control: no-cache' "$origin$endpoint" | cmp - "$stage/web/site${endpoint}index.html"
done
test "$(curl -sS -o /dev/null -w '%{http_code}' "$origin/api/artist-entry/manage/openings")" = "401"
curl -fsS "$origin/api/artist-entry/openings" > "$stage/public-openings.json"
docker inspect --format '{{.Id}}' "${other[@]}" > "$stage/data.after"
cmp "$stage/data.before" "$stage/data.after"
trap - ERR
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Health.Status}}' ip-actor-platform-web-1 ip-actor-platform-backend-1
