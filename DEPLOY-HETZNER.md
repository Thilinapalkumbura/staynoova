# Deploying Staynoova on Hetzner (≈ $10/month)

One small Hetzner server runs everything (the app, PostgreSQL and Caddy for HTTPS), with Cloudflare in front for speed and protection. Every push to `main` is tested first, and only deployed if all tests pass. A release that fails its health check is rolled back automatically.

```
Visitor → Cloudflare (CDN, DDoS protection, HTTPS) → Hetzner server: Caddy → app → PostgreSQL
                                                              photos → Cloudflare R2 · email → Resend
                                                              nightly DB backup → private R2 bucket
```

Takes about an hour the first time. You need: the code on **GitHub** (private repo is fine), a **Hetzner Cloud** account, and **staynoova.com on Cloudflare**.

> The Railway guide (DEPLOY.md) is the alternative. Use one or the other, not both.

---

## 1. An SSH key on your computer

If you don't have one yet (check with `ls ~/.ssh/id_ed25519.pub`):

```bash
ssh-keygen -t ed25519 -C "you@staynoova"     # press Enter for the defaults; choose a passphrase
cat ~/.ssh/id_ed25519.pub                     # you'll paste this into Hetzner
```

## 2. Create the server

Hetzner Console → **Create a project** → **Add server**:

| Setting | Choose |
|---|---|
| Location | **Falkenstein / Nuremberg** (Germany) or **Helsinki**. Cheapest, and Cloudflare makes it fast worldwide. |
| Image | **Ubuntu 24.04** |
| Type | **CX23** (2 vCPU, 4 GB, x86) or **CAX11** (2 vCPU, 4 GB, Arm). Both work. |
| Networking | Public IPv4 + IPv6 |
| SSH keys | **Add SSH key** → paste your `id_ed25519.pub` |
| Backups | **On** (~20% extra; whole-server snapshots, on top of the nightly database backups) |
| Name | `staynoova` |

Note the server's **IPv4 address**. Below it's written `SERVER_IP`.

## 3. Secure the server (one script)

From the project folder on your computer:

```bash
scp deploy/hetzner/setup-server.sh root@SERVER_IP:/root/
ssh root@SERVER_IP bash /root/setup-server.sh
```

It installs Docker, a firewall (only SSH, HTTP and HTTPS open), fail2ban and automatic security updates (with a reboot at 04:00 UTC when one needs it). It also adds swap and creates the `deploy` user with your key, then **turns off SSH passwords and root login**.

**Before closing that window**, check in a new terminal that this works:

```bash
ssh deploy@SERVER_IP
```

From now on you always log in as `deploy`.

## 4. Cloudflare: DNS and HTTPS

In Cloudflare → staynoova.com:

1. **DNS → Records** (delete old records for `@`/`www` first):
   - `A` · name `@` · IPv4 = `SERVER_IP` · **Proxied (orange cloud)**
   - `A` · name `www` · IPv4 = `SERVER_IP` · **Proxied**
2. **SSL/TLS → Overview** → mode **Full (strict)**.
3. **SSL/TLS → Edge Certificates** → **Always Use HTTPS: On**, **Minimum TLS: 1.2**.
4. **SSL/TLS → Origin Server → Create Certificate**. Keep the defaults (hostnames `staynoova.com` and `*.staynoova.com`, 15 years), then **Create**. Copy the two boxes into files on your computer named `origin.pem` (the certificate) and `origin.key` (the private key), and upload them:

   ```bash
   scp origin.pem origin.key deploy@SERVER_IP:/opt/staynoova/shared/certs/
   ssh deploy@SERVER_IP chmod 600 /opt/staynoova/shared/certs/origin.key
   rm origin.key   # don't keep the private key lying around on your computer
   ```

The server only accepts connections from Cloudflare, so nobody can bypass Cloudflare's protection or fake visitor IPs. The list of Cloudflare addresses is refreshed automatically.

## 5. Photos and backups: Cloudflare R2

Cloudflare → **R2** (enable it; the free tier covers 10 GB):

1. **Create bucket** `staynoova-photos` → Settings → **Custom Domain** → `images.staynoova.com` (public).
2. **Create bucket** `staynoova-backups`. Keep it **private** (no public access). Settings → **Object lifecycle rules** → delete objects after **30 days**.
3. **Manage R2 API Tokens → Create API token**, twice:
   - "staynoova-photos": **Object Read & Write**, only bucket `staynoova-photos`
   - "staynoova-backups": **Object Read & Write**, only bucket `staynoova-backups`

   Each shows an **Access Key ID** and **Secret Access Key** once. Copy them for step 7. Your **Account ID** is on the R2 overview page.

## 6. Email: Resend

[resend.com](https://resend.com) → **Domains → Add** `staynoova.com` → add the DNS records it shows in Cloudflare (DNS only, grey cloud) → **Verify**. Then **API Keys → Create** (sending access).

## 7. Settings on the server

```bash
scp deploy/hetzner/env.production.example deploy@SERVER_IP:/opt/staynoova/shared/.env.production
scp deploy/hetzner/backup.env.example     deploy@SERVER_IP:/opt/staynoova/shared/backup.env
ssh deploy@SERVER_IP
chmod 600 /opt/staynoova/shared/.env.production /opt/staynoova/shared/backup.env
openssl rand -base64 48     # → SESSION_SECRET
openssl rand -hex 24        # → POSTGRES_PASSWORD
nano /opt/staynoova/shared/.env.production    # fill in everything marked REQUIRED, plus email and R2 photos
nano /opt/staynoova/shared/backup.env         # the backup bucket token from step 5
```

Keep a copy of these two files in your password manager. Without `POSTGRES_PASSWORD` and the backup keys, backups can't be restored on a new server.

## 8. GitHub: automatic deploys

1. Make a key just for GitHub Actions (on your computer) and allow it on the server:

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/staynoova_deploy -N "" -C "github-actions"
   ssh deploy@SERVER_IP "cat >> ~/.ssh/authorized_keys" < ~/.ssh/staynoova_deploy.pub
   ssh-keygen -F SERVER_IP          # prints the server's host key from your known_hosts (from step 3)
   ```

2. GitHub repo → **Settings → Secrets and variables → Actions**:

   | Type | Name | Value |
   |---|---|---|
   | Secret | `HETZNER_HOST` | `SERVER_IP` |
   | Secret | `HETZNER_SSH_KEY` | contents of `~/.ssh/staynoova_deploy` (the private key, all lines) |
   | Secret | `HETZNER_KNOWN_HOSTS` | the line(s) printed by `ssh-keygen -F SERVER_IP` (without the `# Host … found` line) |
   | Variable | `DEPLOY_TARGET` | `hetzner` |
   | Variable | `SITE_URL` | `https://staynoova.com` |

3. Optional: **Settings → Environments → production → Required reviewers** if you want to approve each deploy with a click.

## 9. First deploy

Push to `main`. In GitHub → **Actions**:

1. **CI** runs lint, typecheck, all tests, the browser and SEO tests, and a full deployment rehearsal (≈ 10 min).
2. When it passes, **Deploy (Hetzner)** uploads the code, builds it on the server, backs up the database, runs migrations, switches over and checks `https://staynoova.com/api/health`.

Then create your admin account:

```bash
ssh deploy@SERVER_IP
/opt/staynoova/app/deploy/hetzner/create-admin.sh --email you@example.com --name "Your Name"
```

Open https://staynoova.com, log in, and send a test email from **Admin → Emails**.

## Testing on the IP address before launch (optional)

To test on the real server without the domain being public:

1. On the server: `/opt/staynoova/app/deploy/hetzner/ip-access.sh on SERVER_IP`
2. Cloudflare → DNS: delete the `A` records for `@` and `www` (keep `images` and the email records).
3. GitHub → Settings → Secrets and variables → Actions → **Variables**: set `SITE_URL` to `https://SERVER_IP`.

Open `https://SERVER_IP`. The browser warns once about the certificate (it's self-signed): choose
**Advanced → Proceed**. The IP site sends `X-Robots-Tag: noindex`, deploys keep the setting, and email
links point to the IP. Rate limits use the visitor IP seen by Caddy, because there's no Cloudflare in front.

**Going live:** run `ip-access.sh off`, add the two `A` records back (Proxied), and set `SITE_URL` back to
`https://staynoova.com`.

## 10. After launch

- **Uptime alerts:** a free [UptimeRobot](https://uptimerobot.com) or [Better Stack](https://betterstack.com) check on `https://staynoova.com/api/health`.
- **Google:** add the site in Google Search Console and submit `https://staynoova.com/sitemap.xml`.
- **Test a restore once** (see below), so you know backups work before you need them.

---

## Everyday commands (on the server, as `deploy`)

All scripts are in `/opt/staynoova/app/deploy/hetzner/`.

| Task | Command |
|---|---|
| See what's running | `docker compose -p staynoova ps` |
| App logs | `docker compose -p staynoova logs -f --tail 100 app` |
| Deploy history | `tail -50 /opt/staynoova/shared/deploy.log` |
| Back up the database now | `./backup-db.sh` |
| List backups | `./restore-db.sh` |
| Restore a backup | `./restore-db.sh /opt/staynoova/shared/backups/<file>.sql.gz` (makes a safety backup first) |
| Restore from R2 | `./restore-db.sh --from-r2 <file>.sql.gz` |
| Go back to the previous version | `./rollback.sh` |
| Test on the IP address / go live | `./ip-access.sh on SERVER_IP` / `./ip-access.sh off` (see above) |
| Redeploy without new code | re-run the last **CI** workflow in GitHub Actions |

**Rollbacks don't undo database migrations.** Keep each release's migrations backward compatible: add columns and tables freely, but drop or rename them in a later release. If you have to undo a migration, restore the backup taken just before that deploy (`…-predeploy.sql.gz`).

## How it's protected

- SSH: keys only, no root login, rate limited, fail2ban. Firewall: only ports 22, 80 and 443.
- Web traffic only from Cloudflare; the app and database aren't reachable from the internet.
- Automatic security updates; the app's images are rebuilt on every deploy.
- Secrets live only in `/opt/staynoova/shared` (readable by `deploy` only), never in Git. The app can't read the backup keys.
- Backups: nightly, plus before every deploy and restore. Kept 7 days on the server and 30 days in R2, plus Hetzner's server snapshots.

## Troubleshooting

| Problem | Check |
|---|---|
| Deploy failed in GitHub | Open the failed step; the server prints the app's last log lines. The previous version keeps running. |
| Cloudflare "Error 521/522" | `docker compose -p staynoova ps` (is caddy running?), and that the DNS records point to `SERVER_IP`. |
| Cloudflare "Error 526" | The origin certificate is missing or wrong in `/opt/staynoova/shared/certs`, or SSL mode isn't Full (strict). |
| Everyone hits the login limit | `TRUSTED_IP_HEADER=cf-connecting-ip` missing in `.env.production`. |
| Disk filling up | `docker system df`, then `docker builder prune -f`. |
| Server is slow during deploys | Builds run on the server; they're short. If it's always slow, resize to the next server type in the Hetzner Console (the data stays). |
