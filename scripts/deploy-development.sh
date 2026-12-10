#!/bin/sh
set -eu
umask 077

[ "$JOB_NAME" = inctagram-development ] && [ "$IMAGE_CHANNEL" = dev ] &&
    [ "$IMAGE_REPO" = ghcr.io/alextsapin/inctagram-frontend ] &&
    [ "$IMAGE_TAG" = "dev-${BUILD_NUMBER}-$(git rev-parse --short=12 HEAD)" ] ||
    { echo 'Unexpected development deployment context' >&2; exit 1; }

next_image="$IMAGE_REPO:$IMAGE_TAG"
cd /opt/inctagram-dev-deploy
unset FRONTEND_IMAGE
compose() {
    docker compose --project-name inctagram-dev-deploy --env-file .env -f compose.yaml "$@"
}
start_frontend() {
    compose up -d --pull never --no-build --no-deps frontend
}
check_container_health() {
    for attempt in 1 2 3 4 5 6; do
        echo "Checking inctagram-dev ${2:-/} (attempt $attempt/6)"
        if [ "$(timeout 5 docker inspect -f '{{.State.Running}} {{.Image}}' inctagram-dev)" = "true $1" ] &&
            timeout 8 docker exec inctagram-dev node -e '
                fetch("http://127.0.0.1:3000" + process.argv[1], {redirect: "manual", signal: AbortSignal.timeout(5000)})
                    .then(r => { console.log("HTTP status:", r.status); process.exit(r.status === 200 ? 0 : 1); }).catch(() => process.exit(1))' "${2:-/}"; then
            return 0
        fi
        if [ "$attempt" != 6 ]; then sleep 3; fi
    done
    return 1
}

check_public_https() {
    if ! status=$(curl -q -sS --connect-timeout 3 --max-time 6 -o /dev/null -w '%{http_code}' https://dev.blackdragonmedia.info/); then
        echo 'WARNING: Public HTTPS check failed for https://dev.blackdragonmedia.info/.' >&2
    elif [ "$status" != 200 ]; then
        echo "WARNING: https://dev.blackdragonmedia.info/ returned HTTP $status." >&2
    fi
}

# Single writer for the Compose project, including manual maintenance using this lock.
exec 9>.deploy.lock
flock -n 9
next_id=$(docker image inspect -f '{{.Id}}' "$next_image")
container_id=$(docker inspect -f '{{.Id}}' inctagram-dev)
[ "$(compose ps -q frontend)" = "$container_id" ] || { echo 'Unexpected Compose service/container' >&2; exit 1; }
previous_id=$(docker inspect -f '{{.Image}}' "$container_id")
[ "$next_id" != "$previous_id" ] || { echo "Rollback test requires a different image" >&2; exit 1; }
echo "Rollback test: previous=$previous_id next=$next_id"
previous_image=$(compose config --images frontend)
[ "$(docker image inspect -f '{{.Id}}' "$previous_image")" = "$previous_id" ] ||
    { echo 'The configured image differs from the running frontend' >&2; exit 1; }
[ "$(grep -c '^FRONTEND_IMAGE=' .env)" = 1 ]
[ "$(FRONTEND_IMAGE="$next_image" compose config --images frontend)" = "$next_image" ]

mkdir -p backups
backup=$(mktemp -d "backups/$IMAGE_TAG.XXXXXX")
cp compose.yaml .env "$backup/"
rollback_image="inctagram-dev-rollback:${previous_id#sha256:}"
docker image tag "$previous_id" "$rollback_image"
printf '%s\n' "$previous_id" "$previous_image" "$rollback_image" > "$backup/previous-image"
echo "Saved previous development configuration in $backup"

# The backup and .env are on the same filesystem, so replacement is atomic.
set_image() {
    sed "s|^FRONTEND_IMAGE=.*|FRONTEND_IMAGE=$1|" "$backup/.env" > "$backup/pending.env" &&
        mv -f "$backup/pending.env" .env
}
restore() {
    if [ "$(docker image inspect -f '{{.Id}}' "$previous_image")" = "$previous_id" ]; then
        cp "$backup/.env" "$backup/pending.env" && mv -f "$backup/pending.env" .env || return 1
    else
        set_image "$rollback_image" || return 1
    fi
    start_frontend && check_container_health "$previous_id"
}
rollback_on_failure() {
    trap - EXIT
    trap '' HUP INT TERM
    echo "Development deployment failed. Restoring $previous_image" >&2
    if restore; then
        echo 'Previous development version restored and healthy.' >&2
    else
        echo "ROLLBACK FAILED. Inspect inctagram-dev and $backup." >&2
    fi
    exit 1
}

trap rollback_on_failure EXIT
trap 'exit 1' HUP INT TERM
set_image "$next_image"
[ "$(compose config --images frontend)" = "$next_image" ]
start_frontend
# TEMPORARY: deliberately fail only the new development deployment health check.
check_container_health "$next_id" /rollback-test
trap - EXIT HUP INT TERM
echo "Development is healthy on $next_image."
check_public_https
