#!/bin/sh
set -eu
umask 077
cd /opt/ip_actor_platform
stage=/opt/ip_actor_platform/releases/pen-uniapp-20261222-v1
mkdir -p "$stage"
tar -xzf /tmp/ruiyin-pen-web-20261222.tar.gz -C "$stage"
test "$(docker inspect --format '{{.Config.Image}}' ip-actor-platform-web-1)" = ip-actor-web:report-suites-20261221-v1
test "$(docker inspect --format '{{.Config.Image}}' ip-actor-platform-backend-1)" = ip-actor-backend:word-templates-20261221-v2
cp -p docker-compose.override.yml "$stage/override.before.yml"
docker inspect --format '{{.Name}} {{.Id}}' ip-actor-platform-backend-1 ip-actor-platform-mysql-1 ip-actor-platform-redis-1 ip-actor-platform-public-collection-worker-1 > "$stage/nonweb.before"
docker build --network=none -t ip-actor-web:pen-uniapp-20261222-v1 "$stage" > "$stage/build.log" 2>&1
docker run --rm --network=none --entrypoint nginx ip-actor-web:pen-uniapp-20261222-v1 -t
printf '%s\n' 'Prepared ip-actor-web:pen-uniapp-20261222-v1'
