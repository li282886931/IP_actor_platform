#!/bin/bash
set -euo pipefail
umask 077
cd /opt/ip_actor_platform
exec 8>releases/web-activation.lock
flock -w 30 8
tag=pen-role-parity-20261224-v2
old=ip-actor-web:pen-role-parity-20261224-v1
stage="$PWD/releases/$tag"
test "$(docker inspect -f '{{.Config.Image}}' ip-actor-platform-web-1)" = "$old"
mkdir "$stage"
tar xzf /tmp/pen-role-parity-20261224-v2.tgz -C "$stage"
cp -p docker-compose.override.yml "$stage/override.before.yml"
other=(ip-actor-platform-backend-1 ip-actor-platform-mysql-1 ip-actor-platform-redis-1 ip-actor-platform-public-collection-worker-1)
docker inspect --format '{{.Id}}' "${other[@]}" > "$stage/other.before"
docker build --network=none --build-arg BASE="$old" -t "ip-actor-web:$tag" "$stage" > "$stage/build.log" 2>&1
docker run --rm --network=none --entrypoint nginx "ip-actor-web:$tag" -t
cmp docker-compose.override.yml "$stage/override.before.yml"
docker run --rm -i --network=none -u 0 --entrypoint python -v "$PWD:/platform" -w /platform ip-actor-backend:pen-role-parity-20261224-v1 - "$old" "$tag" <<'PY'
from pathlib import Path
import os, sys
p = Path("docker-compose.override.yml")
contents = p.read_text()
assert contents.count(sys.argv[1]) == 1
tmp = p.with_suffix(".brand-grid.tmp")
tmp.write_text(contents.replace(sys.argv[1], "ip-actor-web:" + sys.argv[2]))
tmp.chmod(0o600)
os.replace(tmp, p)
PY
activate() { docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-build --no-deps --wait --wait-timeout 120 web; }
rollback() {
  rc=$?
  trap - ERR
  cp -p "$stage/override.before.yml" docker-compose.override.yml
  activate
  exit "$rc"
}
trap rollback ERR
activate
curl -fsS -H 'Cache-Control: no-cache' https://ruiyinchang.com/h5/ | cmp - "$stage/site/h5/index.html"
curl -fsS https://ruiyinchang.com/api/ping
docker inspect --format '{{.Id}}' "${other[@]}" > "$stage/other.after"
cmp "$stage/other.before" "$stage/other.after"
trap - ERR
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Health.Status}}' ip-actor-platform-web-1 ip-actor-platform-backend-1
