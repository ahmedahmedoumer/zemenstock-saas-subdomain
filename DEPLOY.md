# Deploy Zemen Stock on the VPS

This launch is the inventory product only. The ecommerce shop is not deployed.

| App | Code on the VPS | Public address | Process |
| --- | --- | --- | --- |
| API | `/var/www/zemenstocks/api` | `https://api.zemenstocks.com` | `127.0.0.1:4100` |
| Stock web | `/var/www/zemenstocks/stock` | `https://zemenstocks.com` and `https://{client}.zemenstocks.com` | `127.0.0.1:3001` |
| Mobile | built with EAS | talks to the API and `https://zemenstocks.com` | — |
| Clone of this repository | `/var/www/zemenstocks/zemenstock` | — | — |

`https://zemenstocks.com` is the landing page where a business is created. Each client then signs in on its own subdomain, for example `https://abebe-shop.zemenstocks.com`. The original stock is `https://zemen.zemenstocks.com`. `api` and `www` are reserved and cannot be client names.

## 1. Point DNS at the VPS

Create these records, all with the VPS public IP:

- `A` `zemenstocks.com`
- `A` `www.zemenstocks.com`
- `A` `api.zemenstocks.com`
- `A` `*.zemenstocks.com`

Wait until these all return the VPS IP:

```bash
dig +short zemenstocks.com
dig +short api.zemenstocks.com
dig +short zemen.zemenstocks.com
```

Without the wildcard record, the landing page can load while a client subdomain cannot.

## 2. Prepare the server

Node 22, PM2, Nginx, rsync and the Postgres client are needed. `deploy/bootstrap-vps.sh` installs them. Create the folders:

```bash
mkdir -p /var/www/zemenstocks/api/uploads /var/www/zemenstocks/stock /var/www/zemenstocks/zemenstock
```

Create the database if there is none yet. Use only letters and digits in the password, because it also goes into an address:

```bash
sudo -u postgres psql <<'SQL'
CREATE USER zemen_user WITH PASSWORD 'replace-with-a-long-db-password';
CREATE DATABASE zemenstock_db OWNER zemen_user;
SQL
```

The database must belong to the user the apps sign in with. For an older one: `ALTER DATABASE zemenstock_db OWNER TO zemen_user;`

## 3. Write the settings

Fill in the first five lines and paste the whole block. It writes both `.env` files with the same secrets.

```bash
DB_NAME='zemenstock_db'
DB_USER='zemen_user'
DB_PASS='your-database-password'
ADMIN_EMAIL='you@yourdomain.com'
ADMIN_PASS='choose-a-strong-password'
AUTH_SECRET=$(openssl rand -hex 32)
API_TOKEN=$(openssl rand -hex 32)
umask 077
cat > /var/www/zemenstocks/api/.env <<END
NODE_ENV=production
HOST=127.0.0.1
PORT=4100
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USERNAME=$DB_USER
DB_PASSWORD=$DB_PASS
DB_DATABASE=$DB_NAME
ROOT_DOMAIN=zemenstocks.com
DEFAULT_TENANT_SLUG=zemen
ADMIN_EMAIL=$ADMIN_EMAIL
CORS_ORIGIN=https://zemenstocks.com,https://www.zemenstocks.com
BETTER_AUTH_SECRET=$AUTH_SECRET
INTERNAL_API_TOKEN=$API_TOKEN
STOREFRONT_ENABLED=false
SEED_DEMO_DATA=false
TRUST_PROXY_HOPS=1
END
cat > /var/www/zemenstocks/stock/.env <<END
NODE_ENV=production
DATABASE_URL=postgresql://$DB_USER:$DB_PASS@127.0.0.1:5432/$DB_NAME
BETTER_AUTH_SECRET=$AUTH_SECRET
BETTER_AUTH_URL=https://zemenstocks.com
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD=$ADMIN_PASS
ADMIN_NAME=Zemen Stock
NEXT_PUBLIC_API_URL=https://api.zemenstocks.com
API_URL=http://127.0.0.1:4100
NEXT_PUBLIC_APP_URL=https://zemenstocks.com
NEXT_PUBLIC_ROOT_DOMAIN=zemenstocks.com
NEXT_PUBLIC_DEFAULT_TENANT_SLUG=zemen
NEXT_PUBLIC_STOREFRONT_ENABLED=false
NEXT_PUBLIC_SUPPORT_EMAIL=support@zemenstocks.com
STOREFRONT_ENABLED=false
INTERNAL_API_TOKEN=$API_TOKEN
DESKTOP_RELEASE_DIR=/var/www/zemenstocks/zemenstock/desktop
END
umask 022
```

`ADMIN_EMAIL` owns the original stock and opens `https://zemenstocks.com/admin`. `ADMIN_PASSWORD` is used once, when the
account is made; `bash /var/www/zemenstocks/zemenstock/deploy/admin-password.sh` sets another one later. `NEXT_PUBLIC_*` values are baked in at build time, so release the stock app again after changing one.
Never set `NEXT_PUBLIC_ADMIN_EMAIL` or `NEXT_PUBLIC_ADMIN_PASSWORD` on the server.

## 4. Certificate

One wildcard certificate covers the site, the API and every client. acme.sh proves the domain through Porkbun's API and
renews by itself. Turn on **API Access** for the domain at Porkbun and create a key at https://porkbun.com/account/api.

```bash
curl https://get.acme.sh | sh -s email=you@yourdomain.com
export PORKBUN_API_KEY='pk1_...'
export PORKBUN_SECRET_API_KEY='sk1_...'
~/.acme.sh/acme.sh --issue --server letsencrypt --dns dns_porkbun -d zemenstocks.com -d '*.zemenstocks.com'
mkdir -p /etc/ssl/zemenstocks
~/.acme.sh/acme.sh --install-cert -d zemenstocks.com \
  --key-file /etc/ssl/zemenstocks/privkey.pem \
  --fullchain-file /etc/ssl/zemenstocks/fullchain.pem \
  --reloadcmd "systemctl reload nginx"
```

## 5. Pull from GitHub and release

The server keeps a clone of `master` in `/var/www/zemenstocks/zemenstock`. `deploy/update.sh` pulls it, copies `api` and
`stock` next to it, and releases the API and then the site.

```bash
cd /var/www/zemenstocks/zemenstock
git init -q -b master
git remote add origin https://github.com/ahmedahmedoumer/zemenstock-saas-subdomain.git
git fetch origin master
git reset --hard origin/master
bash deploy/update.sh
```

If the repository becomes private, add the server's public key under Settings → Deploy keys (read only) and change the
address: `git remote set-url origin git@github.com:ahmedahmedoumer/zemenstock-saas-subdomain.git`.

`release.sh` installs, builds, restarts and waits for an answer. If any of that fails it puts the previous build back.

### Let GitHub Actions do it

The **Deploy** workflow runs the tests on every push to `master`, then signs in to the server and runs the same
`update.sh`. It needs a key:

```bash
ssh-keygen -t ed25519 -N '' -C github-deploy -f ~/.ssh/github_deploy
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/github_deploy
```

In the repository, under Settings → Secrets and variables → Actions, add `VPS_HOST`, `SSH_USER` and `VPS_SSH_KEY` (the
whole private key that was printed). Then delete `~/.ssh/github_deploy` from the server.

Once both are up, let PM2 start them after a reboot:

```bash
pm2 startup systemd -u root --hp /root && pm2 save
```

## 6. Nginx

After the clone, and with the certificate in place:

```bash
rm -f /etc/nginx/sites-enabled/default
cp /var/www/zemenstocks/zemenstock/deploy/nginx/zemenstocks.conf /etc/nginx/sites-available/zemenstocks
ln -sf /etc/nginx/sites-available/zemenstocks /etc/nginx/sites-enabled/zemenstocks
nginx -t && systemctl reload nginx
```

## 7. Check

- https://zemenstocks.com — create a stock
- https://zemenstocks.com/admin — the owner's panel
- https://zemen.zemenstocks.com/login — original stock login
- https://api.zemenstocks.com/health — answers `{"status":"ok"}`

## 8. Mobile app

Production and preview builds already contain:

- `EXPO_PUBLIC_API_URL=https://api.zemenstocks.com`
- `EXPO_PUBLIC_AUTH_URL=https://zemenstocks.com`

Build after the website is live on HTTPS:

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest build --platform ios --profile production
```

`preview` makes an APK you can install directly. `production` makes the store builds. Staff create or open a stock by business name, then sign in with the account email and password. The phone does not use Expo Go against the live server.

To put the apps on Google Play and in the Microsoft Store, follow [STORES.md](STORES.md).

### Windows app

The `Desktop Windows` workflow builds the installer on Windows, installs and starts it once, and keeps it as the
`zemenstock-windows` artifact. On `master` it also copies the installer to `/var/www/zemenstocks/zemenstock/desktop` on the VPS, with the
same three secrets as the other deploys. The stock app reads that folder (`DESKTOP_RELEASE_DIR`, already the default).

- People download it from their profile menu in the portal: **Get the Windows app**. The entry appears once an
  installer is on the server. Only a signed-in person whose account is on, in an active stock, can download it.
- Installed apps ask for a newer version every four hours with the same login, download it, and offer **Restart to
  update**. Every run of the workflow makes a newer version.
- The repository variables `ZEMENSTOCK_URL` and `ZEMENSTOCK_API_URL` change the addresses. Both must be https.
- The installer is not signed. Until you add a code signing certificate (`CSC_LINK` and `CSC_KEY_PASSWORD` for
  electron-builder), Windows SmartScreen warns the first people who run it. The Microsoft Store signs its own copy, which
  the same workflow leaves as the `zemenstock-microsoft-store` artifact.

## 9. Later deploys

Push to `master`, or pull by hand on the server:

```bash
bash /var/www/zemenstocks/zemenstock/deploy/update.sh
```

The `.env` files and `/var/www/zemenstocks/api/uploads` stay as they are.

### Database changes

The API no longer changes the database to match the code. Each change is a migration in `api/src/database/migrations`, and `release.sh api` saves a database backup and then applies the new ones. `TYPEORM_SYNC` is ignored in production, so remove it from an older `/var/www/zemenstocks/api/.env`.

The first release with migrations runs a baseline that only adds what is missing, so it is safe on the database you already have.

See what has been applied, or undo the last migration:

```bash
cd /var/www/zemenstocks/api && npm run migration:show
```

```bash
cd /var/www/zemenstocks/api && npm run migration:revert
```

Going back to the previous build does not undo migrations. If you need the data as it was before a release, stop the API and restore the backup that release saved:

```bash
pm2 stop zemen-api
```

```bash
pg_restore --clean --if-exists --no-owner -h 127.0.0.1 -U zemen_user -d zemenstock_db /var/backups/zemenstock/database-<time>.dump
```

## 10. Backups

```bash
sudo mkdir -p /var/backups/zemenstock
sudo chown "$USER" /var/backups/zemenstock
sudo cp /var/www/zemenstocks/zemenstock/deploy/backup.sh /usr/local/bin/zemenstock-backup
sudo chmod +x /usr/local/bin/zemenstock-backup
(crontab -l 2>/dev/null; echo "15 2 * * * /usr/local/bin/zemenstock-backup") | crontab -
```

Each run saves the database and `/var/www/zemenstocks/api/uploads`, and removes copies older than 14 days. Set `KEEP_DAYS` to keep more. Copy the folder off the VPS as well.

## Checklist

- DNS for `zemenstocks.com`, `www`, `api`, and `*.zemenstocks.com` resolves to the VPS
- `/var/www/zemenstocks/api/.env` and `/var/www/zemenstocks/stock/.env` use the same database, `ADMIN_EMAIL`, `BETTER_AUTH_SECRET`, and `INTERNAL_API_TOKEN`
- `ROOT_DOMAIN` and `NEXT_PUBLIC_ROOT_DOMAIN` are `zemenstocks.com`
- `STOREFRONT_ENABLED=false` and `NEXT_PUBLIC_STOREFRONT_ENABLED=false`
- `/var/www/zemenstocks/stock/.env.local` and `/var/www/zemenstocks/stock/.env.production` are not present during the production build
- `curl https://api.zemenstocks.com/health` returns `{"status":"ok"}`
- `https://zemenstocks.com` can create a client
- `https://zemen.zemenstocks.com/login` loads over HTTPS
- A new client address such as `https://abebe-shop.zemenstocks.com/login` loads over HTTPS
- The phone app is a preview or production build and can sign in
