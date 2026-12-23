# Deploying to a free Oracle Cloud server

This guide puts the site, the game, the game server and the database on one Always Free Oracle server. Two scripts do
the work: `deploy/oracle/setup.sh` for the first install and `deploy/oracle/release.sh` for every update. They set up
what [deploy.md](deploy.md) describes, so read that for the details, Discord and web portals.

Replace `example.org` with your own domain, `you@example.org` with your email and `SERVER_IP` with the server's address.
Oracle changes its menus now and then, so a button may have a slightly different name.

## 1. Create the Oracle account

1. Sign up at <https://www.oracle.com/cloud/free/>. You need a credit card, or a debit card that works like one. Oracle
   refuses prepaid and virtual cards.
2. Choose the **home region** closest to your players. Free servers can only be created there.
3. Turn on two-step sign-in for the account.

## 2. Create the server

1. On your computer, make a key to sign in with, unless you already have one: `ssh-keygen -t ed25519`. It writes the
   public half to `~/.ssh/id_ed25519.pub`.
2. In the Oracle console, open **Compute → Instances → Create instance** and set:

   | Setting | Value |
   |---|---|
   | Image | Canonical Ubuntu 24.04 (not Minimal) |
   | Shape | Ampere, `VM.Standard.A1.Flex` |
   | Size | 1 OCPU and 2 GB of memory |
   | Network | Create a new virtual cloud network with a public subnet, and assign a public IPv4 address |
   | SSH keys | Paste the contents of `id_ed25519.pub` |
   | Boot volume | The default size |

3. Create it and note its **public IP address**.

If Oracle answers "out of host capacity", its free servers in that region are taken for now. Try another availability
domain, or try again later.

The size is small on purpose. Oracle may take back a free server when its processor, network and memory use all stay
under 20% for a week, and a small server is more likely to stay above that.

## 3. Open the web ports

Open the instance's subnet, then its **security list**, and add two ingress rules:

| Source | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | 80 |
| `0.0.0.0/0` | TCP | 443 |

Leave the rule for port 22 as it is. Never open 2567 (the game server) or 5432 (the database).

## 4. Point your domain at the server

- **Your own domain:** at your domain provider, add three `A` records with the server's address: `example.org`,
  `www.example.org` and `play.example.org`. Do not add `AAAA` records.
- **A free name, for testing:** make a name at <https://www.duckdns.org> and set its address to the server's. With
  `yourname.duckdns.org`, the `www.` and `play.` names work without any more setup.

Buy a real domain before launch. Each player's saved progress is tied to the address of the game, so after a move they
would need their save code to get it back.

Check it from your computer before you go on. This must print the server's address: `dig +short play.example.org`

## 5. Run the setup

```sh
ssh ubuntu@SERVER_IP
sudo apt-get update && sudo apt-get install -y git
git clone --depth 1 https://github.com/bansalayush247/coinspiracy.git setup
sudo bash setup/deploy/oracle/setup.sh example.org you@example.org
```

The email goes to Let's Encrypt, which issues the HTTPS certificate. Running the script means you accept its
[terms](https://letsencrypt.org/repository/).

The script installs nginx, Node, Postgres and certbot, opens the ports on the server itself, makes the database and its
secrets, gets the certificate, builds the game and starts it. If it stops, fix what the last lines say and run the same
command again. It keeps the database, the secrets and the certificate it already made.

## 6. Check it

- `https://example.org` shows the site and `https://play.example.org` opens the game.
- `curl -fsS https://play.example.org/colyseus/healthz` answers `{"ok":true}`.
- You can create a private room and join it from a second browser.

## Updating the game

Push to the `main` branch, then on the server:

```sh
sudo bash /opt/byzantine-council/current/deploy/oracle/release.sh
```

It builds the new version while the old one keeps running, then restarts the game server, which ends the matches being
played. If the new version does not start, it goes back to the old one by itself. To go back by hand, add `--rollback`.
A rollback changes the code only, never the database.

After a change in `deploy/nginx/`, `deploy/systemd/` or `deploy/oracle/`, run the setup from step 5 again from a fresh
clone instead.

## Backups

The server saves the database every night in `/var/backups/byzantine-council` and keeps 14 days. Those copies are lost if
the server is, so copy the newest one to your own computer often, or every day once people play:

```sh
ssh ubuntu@SERVER_IP 'sudo sh -c "cat \"\$(ls -t /var/backups/byzantine-council/*.dump | head -n 1)\""' > bcouncil-$(date +%F).dump
```

Also keep a private copy of `/etc/byzantine-council/server.env` in a password manager. If its `SESSION_SECRET` is lost,
every player is signed out and needs a save code. Never put either file in the repository. [deploy.md](deploy.md) has
the restore command.

## Looking after it

| Task | Command |
|---|---|
| Is the game running? | `systemctl status byzantine-council` |
| Read its log | `sudo journalctl -u byzantine-council -n 100` |
| Restart it | `sudo systemctl restart byzantine-council` |
| Change a setting | `sudo nano /etc/byzantine-council/server.env`, then restart it |
| Free space and memory | `df -h /` and `free -h` |
| Test certificate renewal | `sudo certbot renew --dry-run` |

Ubuntu installs its own security updates every day. nginx and Node come from their makers instead, so once a month run
`sudo apt-get update && sudo apt-get upgrade`, then `sudo reboot`.

Set up a free uptime monitor for the `healthz` address above, so you hear about it when the server is down.
