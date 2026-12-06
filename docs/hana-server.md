# kame on hana-server

| | |
| --- | --- |
| Port | 8791 (host network) |
| LAN | `http://kame.hana-server/` via Caddy on :80 |
| Tailscale | `http://hana-server.taile9bee4.ts.net:8791/` |
| SQLite | `~/kame-data/kame.db` on hana, mounted at `/data` in the container (`KAME_DB=/data/kame.db`) |
| Working state | One row in the same `kame.db` (table `working_state`), so it survives redeploys: `deploy-hana.sh` rsyncs only `~/kame`, excludes `*.db`, and never touches `~/kame-data`; the Quadlet mounts that dir at `/data` |

## Deploy

`./scripts/deploy-hana.sh` rsyncs the repo, builds `localhost/kame:latest` from `Containerfile` on hana, installs `deploy/kame.container` as a user Quadlet and restarts `kame.service`. Do not `systemctl --user enable` the Quadlet.

## One-off steps (need sudo or another repo)

1. Add `deploy/Caddyfile.snippet` to the `Caddyfile` in `~/Developer/hana-server`, add a kame card to its `index.html`, then run its `./deploy.sh` and the `sudo cp … && sudo systemctl reload caddy` line it prints.
2. Mac `/etc/hosts`: append `kame.hana-server` to the `192.168.50.92` line.
3. UFW, Tailscale only: `sudo ufw allow from 100.64.0.0/10 to any port 8791 proto tcp comment 'kame tailscale'`.
4. Backup timer: not set up yet. Copy `install-hana-backup.sh` from risu and stagger it.
