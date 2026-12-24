#!/bin/sh
set -eu
umask 077
cd /opt/ip_actor_platform
stage=/opt/ip_actor_platform/releases/miniapp-auth-20261223-v1
mkdir -p "$stage"
tar -xzf /tmp/ruiyin-mini-auth-20261223.tar.gz -C "$stage"
test "$(docker inspect --format '{{.Config.Image}}' ip-actor-platform-backend-1)" = ip-actor-backend:skills-20261222-v1
cp -p docker-compose.override.yml "$stage/override.before.yml"
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-mysql-1 ip-actor-platform-redis-1 > "$stage/data.before"
docker build --network=none -t ip-actor-backend:miniapp-auth-20261223-v1 "$stage" > "$stage/build.log" 2>&1
docker run --rm --network=none --entrypoint python -e PYTHONPYCACHEPREFIX=/tmp/check ip-actor-backend:miniapp-auth-20261223-v1 -m py_compile /app/app/core/dependencies.py
exec 8>/opt/ip_actor_platform/releases/web-activation.lock
flock -n 8
cmp docker-compose.override.yml "$stage/override.before.yml"
docker run --rm -i --network=none -u 0 --entrypoint python -v /opt/ip_actor_platform:/platform ip-actor-backend:miniapp-auth-20261223-v1 - <<'PY'
from pathlib import Path
import os
p=Path('/platform/docker-compose.override.yml');s=p.read_text()
assert s.count('ip-actor-backend:skills-20261222-v1')==1
s=s.replace('ip-actor-backend:skills-20261222-v1','ip-actor-backend:miniapp-auth-20261223-v1')
t=p.with_suffix('.miniapp-new');t.write_text(s);t.chmod(0o600);os.replace(t,p)
w=Path('/platform/releases/miniapp-auth-20261223-v1/worker.yml')
w.write_text('services:\n  public-collection-worker:\n    image: ip-actor-backend:miniapp-auth-20261223-v1\n');w.chmod(0o600)
PY
if ! docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build --wait --wait-timeout 180 backend > "$stage/switch.log" 2>&1; then
  cp -p "$stage/override.before.yml" docker-compose.override.yml
  docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build backend > "$stage/rollback.log" 2>&1
  cat "$stage/switch.log"
  exit 1
fi
docker compose --env-file deployment.env --env-file deployment.connectors.env -f docker-compose.yml -f docker-compose.override.yml -f releases/public-activity-20261221-v1/worker.yml -f releases/public-activity-20261221-v1/worker-artists.yml -f releases/artist-public-20261222-v1/worker-public-sources.yml -f releases/artist-auto-refresh-20261222-v1/worker-refresh.yml -f releases/complete-20261222-v1/worker-complete.yml -f releases/interactions-20261222-v2/worker-interactions.yml -f releases/skills-20261222-v1/worker-skills.yml -f "$stage/worker.yml" up -d --no-deps --no-build public-collection-worker > "$stage/worker-switch.log" 2>&1
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-mysql-1 ip-actor-platform-redis-1 > "$stage/data.after"
cmp "$stage/data.before" "$stage/data.after"
curl --fail --silent https://ruiyinchang.com/healthz
curl --fail --silent https://ruiyinchang.com/api/ping
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Status}}' ip-actor-platform-backend-1 ip-actor-platform-public-collection-worker-1
