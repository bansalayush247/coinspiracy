#!/usr/bin/env bash
# First install on an Oracle Cloud Ubuntu 24.04 server; safe to run again. Usage: sudo bash deploy/oracle/setup.sh DOMAIN EMAIL
# See docs/deploy-oracle.md. Optional: BC_REPO and BC_BRANCH pick another source than the public repository's main branch.
set -Eeuo pipefail
umask 022
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a

ETC=/etc/byzantine-council
BASE=/opt/byzantine-council
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NGINX_KEYS="8540A6F18833A80E9C1653A42FD21310B49F6B46 573BFD6B3D8FBC641079A6ABABF5BD827BD9BF62 9E9BE90EACBCDE69FE9B204CBCDCD8A38D88A2B3"
NODE_KEYS="6F71F525282841EEDAF851B42F59B5F99B1BE0B4"

say() { printf '\n== %s\n' "$*"; }
die() { printf 'setup: %s\n' "$*" >&2; exit 1; }
trap 'printf "setup: stopped at line %s. Fix the cause and run it again.\n" "$LINENO" >&2' ERR

check_input() {
    [ "$(id -u)" -eq 0 ] || die "run it with sudo"
    # shellcheck disable=SC1091
    [ "$(. /etc/os-release && echo "$ID $VERSION_ID")" = "ubuntu 24.04" ] || die "this script supports Ubuntu 24.04 only"
    printf '%s' "$DOMAIN" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' ||
        die "the domain must look like example.org, in lower case, without https:// or play."
    printf '%s' "$EMAIL" | grep -Eq '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' || die "the email address looks wrong"
}

# Trusts a signing key only when every primary key in the file is one we expect.
add_key() {
    local url="$1" out="$2" expected="$3" tmp found fpr
    tmp="$(mktemp)"
    curl -fsSL --retry 3 "$url" -o "$tmp"
    found="$(gpg --show-keys --with-colons "$tmp" 2>/dev/null | awk -F: '$1=="pub"{p=1;next} $1=="fpr"&&p{print $10;p=0}')"
    [ -n "$found" ] || die "no signing key at $url"
    for fpr in $found; do
        case " $expected " in *" $fpr "*) ;; *) die "unexpected signing key $fpr from $url" ;; esac
    done
    gpg --dearmor --yes -o "$out" "$tmp"
    chmod 644 "$out"
    rm -f "$tmp"
}

install_packages() {
    say "Installing packages"
    apt-get update -q
    apt-get install -yq ca-certificates curl gnupg git openssl postgresql certbot unattended-upgrades
    add_key https://nginx.org/keys/nginx_signing.key /usr/share/keyrings/bc-nginx.gpg "$NGINX_KEYS"
    add_key https://deb.nodesource.com/gpgkey/nodesource.gpg.key /usr/share/keyrings/bc-nodesource.gpg "$NODE_KEYS"
    # Ubuntu's own nginx 1.24 is older than the config needs.
    echo "deb [signed-by=/usr/share/keyrings/bc-nginx.gpg] https://nginx.org/packages/ubuntu noble nginx" > /etc/apt/sources.list.d/bc-nginx.list
    echo "deb [signed-by=/usr/share/keyrings/bc-nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/bc-nodesource.list
    printf 'Package: nginx\nPin: origin nginx.org\nPin-Priority: 900\n\nPackage: nodejs\nPin: origin deb.nodesource.com\nPin-Priority: 900\n' > /etc/apt/preferences.d/byzantine-council
    apt-get update -q
    apt-get install -yq nginx nodejs
}

# The build needs more memory than a small server has.
add_swap() {
    [ -z "$(swapon --show --noheadings)" ] || return 0
    say "Adding 4 GB of swap"
    [ -f /swapfile ] || { fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile > /dev/null; }
    if swapon /swapfile; then
        grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    else
        echo "setup: swap could not be turned on; carrying on without it" >&2
    fi
}

# Oracle's Ubuntu images reject everything but SSH in their own iptables rules.
open_ports() {
    say "Opening ports 80 and 443 on the server"
    local tool port
    for tool in iptables ip6tables; do
        command -v "$tool" > /dev/null || continue
        for port in 80 443; do
            "$tool" -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null || "$tool" -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
        done
    done
    if command -v netfilter-persistent > /dev/null; then netfilter-persistent save; fi
}

make_users_and_folders() {
    id bcouncil > /dev/null 2>&1 || useradd --system --home /nonexistent --shell /usr/sbin/nologin bcouncil
    # Builds run package install scripts, so they get a user with no access to secrets.
    id bcbuild > /dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/bcbuild --shell /usr/sbin/nologin bcbuild
    install -d -m 755 "$BASE" "$BASE/releases" /var/www/acme /etc/nginx/snippets
    install -d -m 700 "$ETC"
    install -d -m 700 -o postgres -g postgres /var/backups/byzantine-council
}

as_postgres() { (cd / && runuser -u postgres -- "$@"); }

# The password and the secret are made once and never printed.
make_database_and_env() {
    systemctl enable --now postgresql
    if [ ! -f "$ETC/server.env" ]; then
        say "Creating the database and its secrets"
        local password secret
        password="$(openssl rand -hex 32)"
        secret="$(openssl rand -base64 48)"
        if [ "$(as_postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'bcouncil'")" != 1 ]; then
            as_postgres createuser bcouncil
        fi
        as_postgres psql -q -v ON_ERROR_STOP=1 <<< "ALTER ROLE bcouncil LOGIN PASSWORD '$password';"
        (
            umask 077
            sed -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://bcouncil:$password@127.0.0.1:5432/bcouncil|" \
                -e "s|^SESSION_SECRET=.*|SESSION_SECRET=$secret|" \
                -e "s|^ALLOWED_ORIGINS=.*|ALLOWED_ORIGINS=https://play.$DOMAIN|" \
                "$SRC/deploy/env/server.env.example" > "$ETC/server.env.partial"
        )
        mv "$ETC/server.env.partial" "$ETC/server.env"
    elif ! grep -Eq "^ALLOWED_ORIGINS=(.*,)?https://play\.${DOMAIN//./\\.}(,|\$)" "$ETC/server.env"; then
        die "$ETC/server.env is for another domain; add https://play.$DOMAIN to ALLOWED_ORIGINS there, then run this again"
    fi
    if [ "$(as_postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'bcouncil'")" != 1 ]; then
        as_postgres createdb bcouncil --owner bcouncil
    fi
    printf 'DOMAIN=%s\nREPO=%s\nBRANCH=%s\n' "$DOMAIN" "$REPO" "$BRANCH" > "$ETC/deploy.conf"
}

get_certificate() {
    [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ] || return 0
    say "Getting the HTTPS certificate"
    local host
    for host in "$DOMAIN" "www.$DOMAIN" "play.$DOMAIN"; do
        getent ahostsv4 "$host" > /dev/null || die "$host has no address yet; point it at this server and run this again"
    done
    # The full config needs the certificate, so port 80 answers the challenge alone first.
    cat > /etc/nginx/conf.d/byzantine-council.conf << CONF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN www.$DOMAIN play.$DOMAIN;
    access_log off;
    location /.well-known/acme-challenge/ { root /var/www/acme; default_type text/plain; }
    location / { return 404; }
}
CONF
    nginx -t
    systemctl enable nginx
    systemctl restart nginx
    certbot certonly --webroot -w /var/www/acme --non-interactive --agree-tos -m "$EMAIL" --cert-name "$DOMAIN" \
        -d "$DOMAIN" -d "www.$DOMAIN" -d "play.$DOMAIN" ||
        die "no certificate. Check that ports 80 and 443 are open in Oracle's network rules and the names point here"
}

install_nginx_config() {
    say "Installing the web server settings"
    local file name
    [ ! -f /etc/nginx/conf.d/default.conf ] || mv /etc/nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf.disabled
    for file in "$SRC"/deploy/nginx/snippets/*.conf; do
        name="$(basename "$file")"
        sed "s/example\.org/$DOMAIN/g" "$file" > "/etc/nginx/snippets/$name"
    done
    sed "s/example\.org/$DOMAIN/g" "$SRC/deploy/nginx/byzantine-council.conf" > /etc/nginx/conf.d/byzantine-council.conf
    # Checks the whole config as well, and keeps a FRAME_ANCESTORS setting across runs.
    sh "$SRC/deploy/scripts/frame-ancestors.sh"
    install -d /etc/letsencrypt/renewal-hooks/deploy
    printf '#!/bin/sh\nsystemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/byzantine-council.sh
    chmod 755 /etc/letsencrypt/renewal-hooks/deploy/byzantine-council.sh
    systemctl enable nginx
    systemctl restart nginx
}

install_units() {
    install -m 644 "$SRC"/deploy/systemd/byzantine-council.service "$SRC"/deploy/systemd/byzantine-council-backup.service \
        "$SRC"/deploy/systemd/byzantine-council-backup.timer /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable byzantine-council
}

main() {
    [ $# -eq 2 ] || die "usage: sudo bash deploy/oracle/setup.sh example.org you@example.org"
    DOMAIN="$1"
    EMAIL="$2"
    REPO="${BC_REPO:-https://github.com/bansalayush247/coinspiracy.git}"
    BRANCH="${BC_BRANCH:-main}"
    check_input
    install_packages
    add_swap
    open_ports
    make_users_and_folders
    make_database_and_env
    get_certificate
    install_units
    install_nginx_config
    bash "$SRC/deploy/oracle/release.sh"
    systemctl enable --now byzantine-council-backup.timer
    systemctl start byzantine-council-backup.service
    say "Done"
    echo "Site: https://$DOMAIN"
    echo "Game: https://play.$DOMAIN"
}

main "$@"
