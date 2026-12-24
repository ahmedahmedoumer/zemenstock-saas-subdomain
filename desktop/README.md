# Zemen Stock Desktop

Secure Electron shell that opens the stock web app and packages a Windows `.exe`.

## Develop

```bash
cd desktop
npm install
ZEMENSTOCK_URL=http://127.0.0.1:3000 npm start
```

## Build Windows installer / portable exe

Prefer GitHub Actions on Windows (`Desktop Windows` workflow) for reliable `.exe` artifacts.

Locally (Linux can pack `win-unpacked`; NSIS/portable needs Wine or a Windows runner):

```bash
cd desktop
npm install
npm run dist
```

Artifacts land in `desktop/release/`:

- `win-unpacked/Zemen Stock.exe` (unpacked app)
- `ZemenStock-Windows-*-x64.zip` (zip of unpacked app)
- `ZemenStock-Setup-1.0.0.exe` / `ZemenStock-Portable-1.0.0.exe` (from Windows CI)

The app opens `https://zemenstocks.com`, where each stock is a subdomain. To build it for another address, save that address first. The GitHub workflow takes it from the `ZEMENSTOCK_URL` repository variable.

```bash
npm pkg set zemenstockUrl=https://your-stock-host
```

While developing, an environment variable is enough:

```bash
ZEMENSTOCK_URL=https://your-tenant.example.com npm start
```

Security defaults: sandboxed renderer, no Node in the page, navigation limited to that host and its subdomains, external links open in the system browser.
