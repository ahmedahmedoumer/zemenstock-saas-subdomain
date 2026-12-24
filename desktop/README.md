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
ZEMENSTOCK_URL=https://your-stock-host npm run dist
```

Artifacts land in `desktop/release/`:

- `win-unpacked/Zemen Stock.exe` (unpacked app)
- `ZemenStock-Windows-*-x64.zip` (zip of unpacked app)
- `ZemenStock-Setup-1.0.0.exe` / `ZemenStock-Portable-1.0.0.exe` (from Windows CI)

Point the shell at your stock host:

```bash
ZEMENSTOCK_URL=https://your-tenant.example.com npm start
```

Security defaults: sandboxed renderer, no Node in the page, navigation limited to `ZEMENSTOCK_URL` host, external links open in the system browser.
