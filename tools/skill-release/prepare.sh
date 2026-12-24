#!/bin/sh
set -eu
umask 077
cd /opt/ip_actor_platform
stage=/opt/ip_actor_platform/releases/skills-20261222-v1
mkdir -p "$stage"
tar -xzf /tmp/ruiyin-skills-20261222-v1.tar.gz -C "$stage"
test "$(docker inspect --format '{{.Config.Image}}' ip-actor-platform-backend-1)" = ip-actor-backend:interactions-20261222-v2
cp -p docker-compose.override.yml "$stage/override.before.yml"
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-mysql-1 ip-actor-platform-redis-1 > "$stage/data-containers.before"
docker build --network=none -f "$stage/Dockerfile.backend" -t ip-actor-backend:skills-20261222-v1 "$stage" > "$stage/backend-build.log" 2>&1
docker run --rm --network=none --entrypoint python -e PYTHONPYCACHEPREFIX=/tmp/check ip-actor-backend:skills-20261222-v1 -m compileall -q -x '/[.]_' /app/app
