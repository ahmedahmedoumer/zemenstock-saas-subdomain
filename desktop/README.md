# Zemen Stock for Windows

The staff app from `mobile/`, built for a computer and run in Electron. Both share the screens, the sync engine, the
API calls and the rules for offline work, so a change in `mobile/` reaches the phone and the computer together.

What this folder adds:

| File | Does |
| --- | --- |
| `main.js` | The window, the page's requests, saving files and PDFs, one running copy at a time |
| `preload.js` | The small list of things the page may ask for (`window.zemenDesktop`) |
| `src/database.js` | One encrypted SQLite file per stock |
| `src/vault.js` | The login and the database key, encrypted by Windows for the signed-in Windows account |
| `src/server.js` | Gives the page its files, and passes its calls on to the API and the sign-in service only |
| `src/updates.js` | Fetches new versions with the person's login |

## Develop

```bash
npm --prefix ../mobile ci
```

```bash
npm ci
```

```bash
npm run build:app
```

```bash
ZEMENSTOCK_URL=http://localhost:3000 ZEMENSTOCK_API_URL=http://localhost:3001 npm start
```

The addresses must be https, except on this computer. An installed app ignores these variables and uses the ones in
`package.json`. `ZEMENSTOCK_DATA` keeps a development run's files in another folder.

`npm test` checks the vault, the database, the page's server and the updates.

## Build the installer

The `Desktop Windows` workflow does it on Windows, then installs, starts and removes the result. On Linux,
`npm run dist` needs Wine. Files land in `release/`:

- `ZemenStock-Setup-<version>.exe`, the installer, with `latest.yml` for the updates
- `ZemenStock-Portable-<version>.exe`, which needs no installation and does not update itself

`npm run dist:store` makes the package for the Microsoft Store, `ZemenStock-Store-<version>.appx`. It works on Windows only,
and takes the identity from `MS_STORE_IDENTITY_NAME`, `MS_STORE_PUBLISHER` and `MS_STORE_PUBLISHER_NAME`. See `STORES.md`.

See "Windows app" in `DEPLOY.md` for how people get it.

## Where a computer keeps its data

`%APPDATA%\zemenstock-desktop\stock`. Signing out deletes the stock's records there. Uninstalling leaves the folder, so
unsent sales survive a reinstall. If the Windows account that made the key is gone, the file is put aside as
`*.locked-*` and the stock is read from the server again.
