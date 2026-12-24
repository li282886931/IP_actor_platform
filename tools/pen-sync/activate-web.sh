#!/bin/sh
set -eu
umask 077
cd /opt/ip_actor_platform
stage=/opt/ip_actor_platform/releases/pen-uniapp-20261222-v1
exec 8>"$stage/activation.lock"
flock -n 8
test "$(docker inspect --format '{{.Config.Image}}' ip-actor-platform-web-1)" = ip-actor-web:report-suites-20261221-v1
cmp docker-compose.override.yml "$stage/override.before.yml"
docker run --rm -i --network=none -u 0 --entrypoint python -v /opt/ip_actor_platform:/platform ip-actor-backend:word-templates-20261221-v2 - <<'PY'
from pathlib import Path
import os
p=Path('/platform/docker-compose.override.yml');s=p.read_text()
assert s.count('  web:\n')==1
s=s.replace('  web:\n','  web:\n    image: ip-actor-web:pen-uniapp-20261222-v1\n',1)
temp=p.with_suffix('.pen-new');temp.write_text(s);temp.chmod(0o600);os.replace(temp,p)
PY
rollback() {
 cp -p "$stage/override.before.yml" docker-compose.override.yml
 docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build --wait --wait-timeout 120 web >> "$stage/rollback.log" 2>&1
}
if ! docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build --wait --wait-timeout 120 web > "$stage/switch.log" 2>&1; then rollback; cat "$stage/switch.log"; exit 1; fi
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-backend-1 ip-actor-platform-mysql-1 ip-actor-platform-redis-1 ip-actor-platform-public-collection-worker-1 > "$stage/nonweb.after"
if ! cmp "$stage/nonweb.before" "$stage/nonweb.after"; then rollback; exit 1; fi
if ! curl --fail --silent https://ruiyinchang.com/healthz > "$stage/health.txt"; then rollback; exit 1; fi
curl --fail --silent https://ruiyinchang.com/ > "$stage/index.after.html"
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Health.Status}}' ip-actor-platform-web-1 ip-actor-platform-backend-1
