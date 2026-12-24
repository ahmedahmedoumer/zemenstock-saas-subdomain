# Deploy Zemen Stock on the VPS

This launch is the inventory product only. The ecommerce shop is not deployed.

| App | Code on the VPS | Public address | Process |
| --- | --- | --- | --- |
| API | `/api` | `https://api.zemenstocks.com` | `127.0.0.1:4000` |
| Stock web | `/stock` | `https://zemenstocks.com` and `https://{client}.zemenstocks.com` | `127.0.0.1:3001` |
| Mobile | built with EAS | talks to the API and `https://zemenstocks.com` | — |
| Deploy helpers | `/zemenstock` | — | — |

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

SSH in as a sudo user. If Node, Nginx, Postgres, and PM2 are not installed yet:

```bash
# copy the repo's deploy folder up first, or run this after step 3
bash /zemenstock/deploy/bootstrap-vps.sh
```

The folders `/api` and `/stock` must be writable by the user that will run PM2:

```bash
sudo mkdir -p /api/uploads /stock /zemenstock
sudo chown -R "$USER":"$USER" /api /stock /zemenstock
```

Create the database. Use your own password:

```bash
sudo -u postgres psql <<'SQL'
CREATE USER zemen_user WITH PASSWORD 'replace-with-a-long-db-password';
CREATE DATABASE zemenstock_db OWNER zemen_user;
GRANT ALL PRIVILEGES ON DATABASE zemenstock_db TO zemen_user;
SQL
```

If Postgres 15 or newer refuses the grant, also run:

```bash
sudo -u postgres psql -d zemenstock_db -c 'GRANT ALL ON SCHEMA public TO zemen_user;'
```

Generate the shared secrets once and reuse the same values in the API and stock env files:

```bash
openssl rand -base64 48   # BETTER_AUTH_SECRET
openssl rand -hex 32      # INTERNAL_API_TOKEN
```

If an older `.env.production` on a laptop still contains live passwords, rotate those secrets before the public launch.

## 3. Copy the apps onto the VPS

From your computer, in this repository:

```bash
rsync -az --delete \
  --exclude node_modules --exclude dist --exclude uploads \
  --exclude .env --exclude '.env.*' \
  ./api/ user@VPS:/api/

rsync -az --delete \
  --exclude node_modules --exclude .next \
  --exclude .env --exclude '.env.*' \
  ./stock/ user@VPS:/stock/

rsync -az --delete ./deploy/ user@VPS:/zemenstock/deploy/
rsync -az ./DEPLOY.md user@VPS:/zemenstock/DEPLOY.md
```

Keep `/api/uploads` on the server. Later deploys must not delete that folder.

## 4. Write production env files on the VPS

`/api/.env`

```env
NODE_ENV=production
HOST=127.0.0.1
PORT=4000
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USERNAME=zemen_user
DB_PASSWORD=replace-with-a-long-db-password
DB_DATABASE=zemenstock_db
ROOT_DOMAIN=zemenstocks.com
DEFAULT_TENANT_SLUG=zemen
ADMIN_EMAIL=you@yourdomain.com
CORS_ORIGIN=https://zemenstocks.com,https://www.zemenstocks.com
BETTER_AUTH_SECRET=paste-the-generated-secret
INTERNAL_API_TOKEN=paste-the-generated-token
STOREFRONT_ENABLED=false
SEED_DEMO_DATA=false
TRUST_PROXY_HOPS=1
```

`/stock/.env`

```env
NODE_ENV=production
DATABASE_URL=postgresql://zemen_user:replace-with-a-long-db-password@127.0.0.1:5432/zemenstock_db
BETTER_AUTH_SECRET=paste-the-same-generated-secret
BETTER_AUTH_URL=https://zemenstocks.com
ADMIN_EMAIL=you@yourdomain.com
ADMIN_PASSWORD=replace-with-a-strong-admin-password
ADMIN_NAME=Zemen Stock
NEXT_PUBLIC_API_URL=https://api.zemenstocks.com
API_URL=http://127.0.0.1:4000
NEXT_PUBLIC_APP_URL=https://zemenstocks.com
NEXT_PUBLIC_ROOT_DOMAIN=zemenstocks.com
NEXT_PUBLIC_DEFAULT_TENANT_SLUG=zemen
NEXT_PUBLIC_STOREFRONT_ENABLED=false
STOREFRONT_ENABLED=false
INTERNAL_API_TOKEN=paste-the-same-generated-token
```

`ADMIN_EMAIL` is the owner of the original stock and must be the same in both files.

`NEXT_PUBLIC_*` values are baked in at build time. If you change them, rebuild the stock app.

On the VPS, delete leftover local files before `npm run build`:

```bash
rm -f /stock/.env.local /stock/.env.production /stock/.env.development /stock/.env.production.local
```

URL-encode special characters in `DATABASE_URL`. `@` becomes `%40`.

Do not set `NEXT_PUBLIC_ADMIN_EMAIL` or `NEXT_PUBLIC_ADMIN_PASSWORD` on the VPS.

## 5. Build and start with PM2

Deploy the API first, then the stock site:

```bash
bash /zemenstock/deploy/check-env.sh
bash /zemenstock/deploy/release.sh api
bash /zemenstock/deploy/release.sh stock
pm2 startup
pm2 save
```

`check-env.sh` lists anything missing or different between the two `.env` files. For each app, `release.sh` installs, builds, restarts, and waits for an answer. If any of that fails it puts the previous build back and stops.

If older Adewire process names are still running, remove them once:

```bash
pm2 delete adewire-api adewire-stock adewire-shop zemen-api zemen-stock || true
bash /zemenstock/deploy/release.sh
```

Check the processes locally on the VPS:

```bash
curl -s http://127.0.0.1:4000/health
curl -sI http://127.0.0.1:3001/
pm2 logs --lines 50
```

The API refuses to start in production until the secrets, public `ROOT_DOMAIN`, and database settings are present. The stock app does the same.

## 6. Nginx, first over HTTP

Until certificates exist, use the HTTP config so the apps can be checked and Certbot can answer a challenge:

```bash
sudo rm -f /etc/nginx/sites-enabled/default
sudo cp /zemenstock/deploy/nginx/zemenstocks.http.conf /etc/nginx/sites-available/zemenstocks
sudo ln -sf /etc/nginx/sites-available/zemenstocks /etc/nginx/sites-enabled/zemenstocks
sudo nginx -t
sudo systemctl reload nginx
```

Then open `http://zemenstocks.com` and `http://api.zemenstocks.com/health`.

## 7. HTTPS

Issue the API certificate with the Nginx plugin:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.zemenstocks.com
```

The stock site needs a wildcard certificate. That uses a DNS challenge:

```bash
sudo certbot certonly --manual --preferred-challenges dns \
  -d zemenstocks.com -d '*.zemenstocks.com'
```

Certbot will print one or two TXT records named `_acme-challenge.zemenstocks.com`. Add them at your DNS host, wait until `dig +short TXT _acme-challenge.zemenstocks.com` shows the values, then continue.

Install the HTTPS site:

```bash
sudo cp /zemenstock/deploy/nginx/zemenstocks.conf /etc/nginx/sites-available/zemenstocks
sudo nginx -t
sudo systemctl reload nginx
```

If Certbot stored the API certificate in a different folder, edit the `ssl_certificate` lines in that file.

Open:

- https://zemenstocks.com — create a stock
- https://zemen.zemenstocks.com/login — original stock login
- https://api.zemenstocks.com/health — API
- https://abebe-shop.zemenstocks.com — a client created from the website or the phone app

Wildcard certificates from a manual DNS challenge do not renew themselves. Renew before they expire, or switch later to a DNS plugin for your DNS host.

## 8. Mobile app

Production and preview builds already contain:

- `EXPO_PUBLIC_API_URL=https://api.zemenstocks.com`
- `EXPO_PUBLIC_AUTH_URL=https://zemenstocks.com`

Build after the website is live on HTTPS:

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest build --platform ios --profile production
```

`preview` makes an APK you can install directly. `production` makes the store builds. Staff create or open a stock by business name, then sign in with the account email and password. The phone does not use Expo Go against the live server.

### Windows app

The `Desktop Windows` workflow builds the installer on Windows, installs and starts it once, and keeps it as the
`zemenstock-windows` artifact. On `master` it also copies the installer to `/zemenstock/desktop` on the VPS, with the
same three secrets as the other deploys. The stock app reads that folder (`DESKTOP_RELEASE_DIR`, already the default).

- People download it from their profile menu in the portal: **Get the Windows app**. The entry appears once an
  installer is on the server. Only a signed-in person whose account is on, in an active stock, can download it.
- Installed apps ask for a newer version every four hours with the same login, download it, and offer **Restart to
  update**. Every run of the workflow makes a newer version.
- The repository variables `ZEMENSTOCK_URL` and `ZEMENSTOCK_API_URL` change the addresses. Both must be https.
- The installer is not signed. Until you add a code signing certificate (`CSC_LINK` and `CSC_KEY_PASSWORD` for
  electron-builder), Windows SmartScreen warns the first people who run it.

## 9. Later deploys

Copy new code with the same rsync commands, leave the `.env` files and `/api/uploads` in place, then:

```bash
bash /zemenstock/deploy/release.sh api
bash /zemenstock/deploy/release.sh stock
```

Pushing to `master` does the same from GitHub Actions, after the tests pass. When a change touches both apps, the stock site can go live a few minutes before the API. Run **Deploy API** by hand first if that matters.

### Database changes

The API no longer changes the database to match the code. Each change is a migration in `api/src/database/migrations`, and `release.sh api` saves a database backup and then applies the new ones. `TYPEORM_SYNC` is ignored in production, so remove it from an older `/api/.env`.

The first release with migrations runs a baseline that only adds what is missing, so it is safe on the database you already have.

See what has been applied, or undo the last migration:

```bash
cd /api && npm run migration:show
```

```bash
cd /api && npm run migration:revert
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
sudo cp /zemenstock/deploy/backup.sh /usr/local/bin/zemenstock-backup
sudo chmod +x /usr/local/bin/zemenstock-backup
(crontab -l 2>/dev/null; echo "15 2 * * * /usr/local/bin/zemenstock-backup") | crontab -
```

Each run saves the database and `/api/uploads`, and removes copies older than 14 days. Set `KEEP_DAYS` to keep more. Copy the folder off the VPS as well.

## Checklist

- DNS for `zemenstocks.com`, `www`, `api`, and `*.zemenstocks.com` resolves to the VPS
- `/api/.env` and `/stock/.env` use the same database, `ADMIN_EMAIL`, `BETTER_AUTH_SECRET`, and `INTERNAL_API_TOKEN`
- `ROOT_DOMAIN` and `NEXT_PUBLIC_ROOT_DOMAIN` are `zemenstocks.com`
- `STOREFRONT_ENABLED=false` and `NEXT_PUBLIC_STOREFRONT_ENABLED=false`
- `/stock/.env.local` and `/stock/.env.production` are not present during the production build
- `curl https://api.zemenstocks.com/health` returns `{"status":"ok"}`
- `https://zemenstocks.com` can create a client
- `https://zemen.zemenstocks.com/login` loads over HTTPS
- A new client address such as `https://abebe-shop.zemenstocks.com/login` loads over HTTPS
- The phone app is a preview or production build and can sign in
