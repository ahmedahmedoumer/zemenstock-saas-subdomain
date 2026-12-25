# Put the apps in the stores

The phone app goes to Google Play. The Windows app goes to the Microsoft Store. Do the steps in order: the store pages
link to the website, so the website has to be live with the new pages first.

| | Google Play | Microsoft Store |
| --- | --- | --- |
| Account | US$25, once | Free |
| Usual wait | A company account: days. A new personal account: at least 14 days of testing first | A few working days |
| What you upload | `.aab`, made by EAS | `.appx`, made by the `Desktop Windows` workflow |
| Who signs it | Google and EAS | Microsoft |
| Updates | New build, new release | New build, new submission |

## 1. Before you start

- [ ] **Keep the Android name.** It is `com.zemenstocks.app`, in `mobile/app.json`, the name of the older Zemen Stock app
      that is already on Google Play. This app is an update of it, so it needs the same upload key and a higher version
      code than the last one there: `npx eas-cli@latest build:version:set --platform android`. The older app kept its
      records in another database. Its users need an account here before they get the update.
- [ ] **Have an inbox for support.** The new pages show `support@zemenstocks.com`. Create it, or put another address
      in `/var/www/zemenstocks/stock/.env` as `NEXT_PUBLIC_SUPPORT_EMAIL=` and release the website again.
- [ ] **Read the privacy policy** and correct anything that is not true for your business. The text is in
      `stock/src/lib/privacy-policy.ts`. If you turn on `OBSERVE_APP_KEY` in the API, add NestJS Observe to "Who else
      receives it".
- [ ] **Release the website and the API**, then open both pages without signing in:
      <https://zemenstocks.com/privacy> and <https://zemenstocks.com/delete-account>.
- [ ] **Check the demo shop for the reviewers.** The website makes it by itself when it starts:
      <https://demo.zemenstocks.com>, `demo@gmail.com`, `demo1234`, with three products, a purchase and a sale, on a free
      package that never ends. Both stores sign in with it, and refuse an app they cannot open. `DEMO_EMAIL`, `DEMO_PASSWORD` and `DEMO_STOCK=false` in
      `/var/www/zemenstocks/stock/.env` change the login before it is made, or stop it.

## 2. Google Play

### Open the account

1. Go to <https://play.google.com/console/signup>. Choose **An organization** if the business is registered: it needs a
   D-U-N-S number, which is free but can take weeks. Otherwise choose **Yourself**.
2. Pay the US$25 and finish the identity check.

A **personal** account opened after 13 November 2023 must first run a closed test with **at least 12 testers, for 14 days
in a row**, before it may publish for everyone. Ask 15 to 20 people, because the count must not drop below 12.

### Make the build

You need a free account at <https://expo.dev/signup>. Run these on your own computer, inside the repository, with
Node 22 or newer.

```bash
cd mobile && npm ci
```

```bash
npx eas-cli@latest login
```

This links the app to your Expo account and writes a project id into `app.json`. Commit that change.

```bash
npx eas-cli@latest init
```

First a build you can put on your own phone. Try it before anything goes to Google:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Then the build for Google Play. Let EAS create the signing key when it asks, and keep a copy of it
(`npx eas-cli@latest credentials`).

```bash
npx eas-cli@latest build --platform android --profile production
```

EAS counts the version code up by itself. Change `version` in `app.json` when people should see a new number.

### Fill in the store page

Create the app: name **Zemen Stock**, default language English, **App**, **Free**. Category **Business**. Then:

| Field | Use |
| --- | --- |
| App icon | `brand/store/play-icon-512.png` |
| Feature graphic | `brand/store/play-feature-1024x500.png` |
| Phone screenshots | `brand/store/phone/` |
| Short and full description | [Texts](#4-texts), English and Amharic |
| Privacy policy | `https://zemenstocks.com/privacy` |

### Answer the questions under "App content"

- **App access**: all of it needs a login. Give the reviewers' stock, email and password.
- **Ads**: no.
- **Target age**: 18 and over.
- **Content rating**: a business tool. No to everything about violence, gambling, and sharing content with strangers.
- **Financial features**: none. The app records a shop's sales. It does not move money or lend it.
- **Account deletion**: `https://zemenstocks.com/delete-account`. In the app it is under **More > Delete account**.
- **Data safety**: data is collected, encrypted on the way, never shared, and people can ask for deletion. Tick these,
  each as *collected*, *required*, for *app functionality* and *account management*:

| Group | Tick |
| --- | --- |
| Personal info | Name, email address, phone number, user IDs |
| Financial info | Other financial info (the sales, payments and pay that a shop records) |
| Files and docs | Files and docs (payment slips that people attach), *optional* |
| Device or other IDs | Device or other IDs (tells a person's phones apart when they sync) |

Do not tick location, contacts, photos, audio, or messages: the app does not collect them. The camera only reads
barcodes on the phone.

### Upload and publish

1. **Testing > Internal testing > Create release.** Upload the `.aab`, which you download from the build's page on
   expo.dev. Install it from the link Google gives you, and make a sale with the internet off and on.
2. A new personal account: **Closed testing**, add the testers, and keep it running for 14 days. Then **Apply for
   production**.
3. **Production > Create release**, choose Ethiopia and any other country, and send it for review.

Later builds can go up without the browser, once you have given EAS a Google service account key. It never belongs in
this repository.

```bash
npx eas-cli@latest submit --platform android --profile production
```

## 3. Microsoft Store

### Open the account and reserve the name

1. Start at <https://storedeveloper.microsoft.com>. A person needs a government ID and a selfie. A company needs its
   D-U-N-S number or documents, and an email address on its own domain.
2. In Partner Center: **Apps and games > New product > MSIX or PWA app**, and reserve **Zemen Stock**.
3. Open **Product management > Product identity**. Copy three values into the repository on GitHub, under
   **Settings > Secrets and variables > Actions > Variables**:

| Partner Center | Repository variable | Looks like |
| --- | --- | --- |
| Package/Identity/Name | `MS_STORE_IDENTITY_NAME` | `12345Business.ZemenStock` |
| Package/Identity/Publisher | `MS_STORE_PUBLISHER` | `CN=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX` |
| Package/Properties/PublisherDisplayName | `MS_STORE_PUBLISHER_NAME` | `Your Business` |

They are not secret. A package without them is only good for testing, and Partner Center refuses it.

### Make the package

On GitHub open **Actions > Desktop Windows > Run workflow** on `master`. When it is green, download
**zemenstock-microsoft-store** at the bottom of the run and unzip it. The `.appx` inside is what you upload. The Store
signs it, so people see no warning, and it keeps the app up to date by itself.

### Send it in

1. **Packages**: upload the `.appx`. Only **Windows 10/11 Desktop**.
2. **Properties**: category **Business**, privacy policy `https://zemenstocks.com/privacy`, support contact.
3. **Age ratings**: a business tool, no to everything.
4. **Store listing**, English and Amharic: the [texts](#4-texts), the pictures in `brand/store/windows/`, and the two
   `brand/store/microsoft-*.png` images as the store logos.
5. **Submission options**: it asks why the app uses `runFullTrust`. Write: *This is a desktop (Win32) app packaged with
   Electron. It needs full trust to run, and to keep an encrypted database of the shop's records for work without
   internet.*
6. **Notes for certification**: the reviewers' stock, email and password, and: *The camera is used only to scan product
   barcodes.*

### Good to know

- The Store app and the installer from the website are two separate programs with separate data. Anyone who changes
  from one to the other should press **Sync** in the old one first.
- Removing the Store app also removes sales that were never sent.
- The installer from the website stays as it is, and still updates itself.

## 4. Texts

### English

**Short description** (Google, at most 80 characters)

> Stock, sales and purchases for your shop. Works without internet.

**Full description**

> Zemen Stock keeps the stock and the sales of your shop or warehouse in order, on the phone and on the computer.
>
> • Sell and buy, and the stock counts itself
> • Works without internet and sends everything when the connection is back
> • Scan barcodes with the camera
> • Several warehouses, with transfers between them
> • Customers and suppliers, and who still owes what
> • Returns, quotations and expenses
> • Profit and loss, sales and stock reports, as PDF or Excel
> • Staff with their own login, who see only what their role allows
> • Attendance, leave and payroll
> • English and Amharic
>
> Create your stock in a minute, or sign in to one you already have.

### አማርኛ

**Short description**

> የሱቅዎን ክምችት፣ ሽያጭ እና ግዢ ይቆጣጠሩ። ያለ ኢንተርኔትም ይሰራል።

**Full description**

> ዘመን ስቶክ የሱቅዎን ወይም የመጋዘንዎን ክምችት እና ሽያጭ በስልክ እና በኮምፒውተር በሥርዓት ይይዛል።
>
> • ይሽጡ፣ ይግዙ፤ ክምችቱ ራሱን ይቆጥራል
> • ያለ ኢንተርኔት ይሰራል፤ ግንኙነት ሲመለስ ሁሉንም ይልካል
> • ባርኮድ በካሜራ ያነባል
> • ብዙ መጋዘኖች፣ በመካከላቸው ዝውውር
> • ደንበኞች እና አቅራቢዎች፣ ማን ምን እንደቀረበት
> • ተመላሾች፣ የዋጋ ማቅረቢያዎች እና ወጪዎች
> • የትርፍና ኪሳራ፣ የሽያጭ እና የክምችት ሪፖርቶች በPDF ወይም በExcel
> • ሰራተኞች በራሳቸው መግቢያ፣ ሚናቸው የሚፈቅደውን ብቻ ያያሉ
> • የሰራተኞች መገኘት፣ ፈቃድ እና ደመወዝ
> • በአማርኛ እና በእንግሊዝኛ
>
> ክምችትዎን በአንድ ደቂቃ ይፍጠሩ፣ ወይም ወዳለዎት ይግቡ።

## 5. When a store says no

They name the rule that was broken. The usual ones for an app like this:

- **"We could not sign in"**: the reviewers' login is wrong, its package ran out, or the server was down.
- **"Broken or placeholder features"**: the AI assistant still gives one fixed answer. It is off until somebody turns it
  on in Settings, so leave it off in the demo shop while the store looks at the app.
- **"Payments"**: the app may not lead people to pay for a package outside the store. It only says to contact you. Do
  not add prices or payment details to it.
