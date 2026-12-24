#!/bin/sh
set -eu
umask 077
cd /opt/ip_actor_platform
stage=/opt/ip_actor_platform/releases/skills-20261222-v1
exec 8>/opt/ip_actor_platform/releases/web-activation.lock
flock -n 8
cmp docker-compose.override.yml "$stage/override.before.yml"
docker run --rm -i --network=none -u 0 --entrypoint python -v /opt/ip_actor_platform:/platform ip-actor-backend:skills-20261222-v1 - <<'PY'
from pathlib import Path
import os
p=Path('/platform/docker-compose.override.yml');s=p.read_text()
assert s.count('ip-actor-backend:interactions-20261222-v2')==1
s=s.replace('ip-actor-backend:interactions-20261222-v2','ip-actor-backend:skills-20261222-v1')
t=p.with_suffix('.skills-new');t.write_text(s);t.chmod(0o600);os.replace(t,p)
w=Path('/platform/releases/skills-20261222-v1/worker-skills.yml')
w.write_text('services:\n  public-collection-worker:\n    image: ip-actor-backend:skills-20261222-v1\n');w.chmod(0o600)
PY
if ! docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build --wait --wait-timeout 180 backend > "$stage/switch.log" 2>&1; then
  cp -p "$stage/override.before.yml" docker-compose.override.yml
  docker compose --env-file deployment.env --env-file deployment.connectors.env up -d --no-deps --no-build --wait --wait-timeout 180 backend > "$stage/rollback.log" 2>&1
  cat "$stage/switch.log"
  exit 1
fi
docker compose --env-file deployment.env --env-file deployment.connectors.env -f docker-compose.yml -f docker-compose.override.yml -f releases/public-activity-20261221-v1/worker.yml -f releases/public-activity-20261221-v1/worker-artists.yml -f releases/artist-public-20261222-v1/worker-public-sources.yml -f releases/artist-auto-refresh-20261222-v1/worker-refresh.yml -f releases/complete-20261222-v1/worker-complete.yml -f releases/interactions-20261222-v2/worker-interactions.yml -f "$stage/worker-skills.yml" up -d --no-deps --no-build public-collection-worker > "$stage/worker-switch.log" 2>&1
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-mysql-1 ip-actor-platform-redis-1 > "$stage/data-containers.after"
cmp "$stage/data-containers.before" "$stage/data-containers.after"
curl --fail --silent https://ruiyinchang.com/healthz > "$stage/health.after"
curl --fail --silent https://ruiyinchang.com/api/ping > "$stage/ping.after"
docker inspect --format '{{.Name}} {{.Config.Image}} {{.State.Status}}' ip-actor-platform-web-1 ip-actor-platform-backend-1 ip-actor-platform-public-collection-worker-1
