#!/usr/bin/env bash
# Builds the newest code beside the running game, switches to it, and goes back if it does not start.
# Usage: sudo bash /opt/byzantine-council/current/deploy/oracle/release.sh [--rollback]
set -Eeuo pipefail
umask 022

ETC=/etc/byzantine-council
BASE=/opt/byzantine-council
KEEP=3

say() { printf '\n== %s\n' "$*"; }
die() { printf 'release: %s\n' "$*" >&2; exit 1; }

# Reads one value without sourcing the file, so nothing in it is ever executed.
setting() { sed -n "s/^$2=//p" "$1" | tail -n 1; }

switch_to() {
    ln -sfn "$1" "$BASE/.current.new"
    mv -T "$BASE/.current.new" "$BASE/current"
    systemctl restart byzantine-council
}

healthy() {
    local port
    port="$(setting "$ETC/server.env" PORT)"
    for _ in $(seq 1 30); do
        if curl -fsS -m 2 "http://127.0.0.1:${port:-2567}/healthz" > /dev/null 2>&1; then return 0; fi
        sleep 1
    done
    return 1
}

go_live() {
    local next="$1" previous="$2"
    if switch_to "$next" && healthy; then
        if [ -n "$previous" ] && [ "$previous" != "$next" ]; then ln -sfn "$previous" "$BASE/previous"; fi
        return 0
    fi
    journalctl -u byzantine-council -n 20 --no-pager >&2 || true
    if [ -n "$previous" ] && [ "$previous" != "$next" ]; then
        switch_to "$previous" && healthy && die "the new release did not start, so the old one is running again"
        die "the new release did not start, and neither did the old one"
    fi
    die "the game server did not start"
}

build() {
    local dir="$1" domain="$2" repo="$3" branch="$4" discord="$5"
    install -d -o bcbuild -g bcbuild "$dir"
    # A clean environment, so the build never sees root's variables.
    (cd "$dir" && runuser -u bcbuild -- env -i PATH=/usr/bin:/bin HOME=/var/lib/bcbuild LANG=C.UTF-8 \
        REPO="$repo" BRANCH="$branch" SITE_URL="https://$domain" VITE_SITE_URL="https://$domain" \
        VITE_SERVER_URL=/colyseus VITE_DISCORD_CLIENT_ID="$discord" bash -euo pipefail -c '
            # The QA pictures are most of the repository and the server never needs them.
            git clone -q --depth 1 --branch "$BRANCH" --filter=blob:none --no-checkout "$REPO" .
            git sparse-checkout set --no-cone "/*" "!/production/"
            git checkout -q "$BRANCH"
            npm ci --no-audit --no-fund
            [ -n "$VITE_DISCORD_CLIENT_ID" ] || unset VITE_DISCORD_CLIENT_ID
            npm run build
            npm run check:dist -w @byzantine-council/site
        ')
    chown -R root:root "$dir"
    chmod -R go-w,a+rX "$dir"
}

# Only folders named like our own releases, and never the running or the previous one.
prune() {
    local current previous dir
    current="$(readlink -f "$BASE/current")"
    previous="$(readlink -f "$BASE/previous" 2>/dev/null || true)"
    find "$BASE/releases" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/[0-9]{14}' | sort -r |
        tail -n +"$((KEEP + 1))" | while read -r dir; do
        if [ "$dir" != "$current" ] && [ "$dir" != "$previous" ]; then rm -rf -- "$dir"; fi
    done
}

main() {
    [ "$(id -u)" -eq 0 ] || die "run it with sudo"
    [ -f "$ETC/deploy.conf" ] || die "run deploy/oracle/setup.sh first"
    exec 9> /run/byzantine-council-release.lock
    flock -n 9 || die "another release is running"

    local running target dir
    running="$(readlink -f "$BASE/current" 2>/dev/null || true)"

    if [ "${1:-}" = --rollback ]; then
        target="$(readlink -f "$BASE/previous" 2>/dev/null || true)"
        [ -d "$target" ] || die "there is no earlier release to go back to"
        go_live "$target" "$running"
        say "Back on $(basename "$target")"
        return 0
    fi
    [ $# -eq 0 ] || die "the only option is --rollback"

    dir="$BASE/releases/$(date -u +%Y%m%d%H%M%S)"
    say "Building $(basename "$dir") (this can take several minutes)"
    # shellcheck disable=SC2064
    trap "rm -rf -- '$dir'" ERR
    build "$dir" "$(setting "$ETC/deploy.conf" DOMAIN)" "$(setting "$ETC/deploy.conf" REPO)" \
        "$(setting "$ETC/deploy.conf" BRANCH)" "$(setting "$ETC/server.env" DISCORD_CLIENT_ID)"
    trap - ERR
    say "Switching to $(basename "$dir")"
    go_live "$dir" "$running"
    prune
    say "Running $(git -c safe.directory="$dir" -C "$dir" log -1 --format='%h %s')"
}

main "$@"
