# SkulFlow by shacomputec — Setup, APIs, Desktop, Mobile and Deployment

This guide is for the developer (Shacomputec) and for school administrators.

**Security first**
- Keys and passwords that were sent in chat are now exposed. Change them in each provider dashboard (Paystack, Resend, Twilio, BulkSMSGH, hosting/FTP) before you go live.
- Never put a secret key in `src/`, in `VITE_*` variables, or in a Git commit. `VITE_*` values are built into the app and every user can read them.
- Developer keys belong only to the developer. A school enters its own keys in **SMS Center & API Settings**. The developer vault is never copied into school settings.
- The app keeps a full local copy of school data on each computer so it works without internet. With **Online save and auto sync** turned on (section 6), changes upload automatically when internet is available, and newer online records come down to the desktop app, the website and other school computers. Clearing browser data removes the local copy, so keep auto sync on and export reports or backups as well.

---

## 1. Developer account (hidden)

- Sign in on the normal login screen with the username and password given to you privately by the owner. The login screen does not show it and the account is not in **User Management**.
- It cannot be listed, edited or removed by any school admin. The password is stored only as a SHA-256 hash in `src/lib/developer.ts`.
- The developer account sees every page and gets a **Developer Console** item in the Administration menu. No other role sees that item. The console is the developer-only admin console: it shows Paystack payment status, Paystack sales, the license key generator and the developer vault.
- Note: this is a client-side app. A skilled person who controls the computer can still change browser code. For strong protection, check licenses on a server.

## 2. Trial and license keys

- There is no demo mode. A 30-day trial starts the first time the app runs on a computer. The top bar shows `Trial · N days left`.
- When the trial ends, the app shows the **Activate your license** screen before the system can be used.
- Plans (one key = one person, school, community, district or region; one computer):

| Plan | Price (GH₵) | Days | Scope name to type |
|---|---:|---:|---|
| Single User | 199 | 365 | Full name or email of the user |
| Single School | 499 | 365 | Exact school name |
| Community | 899 | 365 | Community name |
| District | 1499 | 365 | District name |
| Region | 2999 | 365 | Region name |

- Key format: `SCC2-<encoded plan, expiry, nonce, scope code>.<signature>`. The signature uses ECDSA P-256 from the server's private key. The app holds only the public key, so it checks the signature, expiry and exact scope name offline, but it cannot make a valid key.
- Old `SCC1` keys are refused. They used a fixed checksum that could be copied. Any old key must be replaced with a new signed key.
- Activate: paste the key and type the exact scope name used when the key was made. Admins can also do this in **Admin Settings → License and trial**.
- **Device binding:** The app saves each active license with the device ID of the computer where it was activated. A saved license copied to another computer does not start. A Windows desktop install uses a stable ID made from the Windows machine ID.
- **Offline activation:** The key signature, exact name and expiry are checked on the computer, so activation works without internet. When the computer is offline, the two-device check is saved as pending and finishes the next time the app is online. If the server finds the key on two other devices, it removes the license from this computer.
- **Developer Console → License key generator**: enter the developer admin key in the vault, then make a key. The server signs it with `LICENSE_SIGNING_PRIVATE_KEY`. Copy the key and send it to the buyer. The list of manual keys is kept only in the developer's browser (`shacomputec.licenses.v1`). A key marked Revoked is only marked in this local list; offline keys already sent cannot be cancelled.
- **Developer Console → Developer API vault**: save your support details, the developer admin key (for the sales list), and reference details for Resend, BulkSMSGH and Twilio. This stays in the developer's browser only (`shacomputec.developer.v1`). Paystack public and secret keys are not stored in the vault; put them only in the hosting environment.

## 3. Automatic license after Paystack payment (live sales)

1. Deploy the project to Vercel (see section 7). The serverless endpoints in `api/` go with it:
   - `GET /api/paystack-config` — tells the Buy page and the Developer Console if the Paystack keys are set. It never returns a secret key.
   - `POST /api/paystack-verify` — checks the payment by reference with Paystack. It checks that the amount matches the plan and that the plan and exact name match the details saved when the Paystack window opened. It signs one SCC2 key for that payment (a retry gives the same plan, name and expiry), and tries to send it by email, SMS and WhatsApp.
   - `POST /api/paystack-sales` — lists successful Paystack payments for the Developer Console. It needs the developer admin key. The buyer name is cleaned so old `Name — Plan` values show as just the buyer name.
   - `POST /api/license-issue` — signs a manual SCC2 key for the Developer Console. It needs the developer admin key and `LICENSE_SIGNING_PRIVATE_KEY`.
   - `POST /api/send-message` — sends a school's SMS, email or WhatsApp message with the school's own keys (or server keys).
2. In Vercel → Project → Settings → Environment Variables, add the names from `.env.example`:
   - `PAYSTACK_PUBLIC_KEY` (required; public key used by the Buy License page)
   - `PAYSTACK_SECRET_KEY` (required; checks payments on the server)
   - `DEVELOPER_ADMIN_KEY` (required for the Paystack sales list and manual key signing in the Developer Console; use a long private value)
   - `LICENSE_SIGNING_PRIVATE_KEY` (required; the private ECDSA P-256 JWK that signs SCC2 license keys. The matching public key is in `src/lib/license.ts`.)
   - `GEMINI_API_KEY` (live AI with picture reading for every user; free key from Google AI Studio). You can use `OPENAI_API_KEY`, `ARK_API_KEY` (BytePlus ModelArk), `OPENROUTER_API_KEY`, or `AI_API_KEY` with `AI_BASE_URL` and `AI_MODEL` instead. Optional: `AI_MODEL`, `AI_BASE_URL`, `AI_VISION=off`.
   - `RESEND_API_KEY`, `EMAIL_FROM` (email delivery)
   - `BULKSMSGH_API_KEY`, `SMS_SENDER_ID`, `SMS_ENDPOINT` (SMS delivery)
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` (WhatsApp delivery)
   - `MTN_MOMO_SUBSCRIPTION_KEY` (MTN key; saved for Mobile Money. Card and Mobile Money payments still run through Paystack.)
   - `VITE_LICENSE_API_URL` (optional; empty means `/api` on the same site)
   - `SEND_GATEWAY_KEY` (optional shared secret for `/api/send-message`)
3. Redeploy after you add or change variables. `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY` and `DEVELOPER_ADMIN_KEY` are read by the server at run time, so you do not need to rebuild the app when you change them. `VITE_PAYSTACK_PUBLIC_KEY` is only an optional build-time fallback.
4. Put the live Paystack public key (`pk_live_...`) and live secret key (`sk_live_...`) in Vercel for real sales. For a test, use the test keys (`pk_test_...`, `sk_test_...`) first. Do not paste keys in the Developer Console or in chat. The Developer Console shows **Set** or **Missing** for each server key.
5. Buyer flow: the **Buy License** page is available only in the **Developer Console** (Developer Console → Paystack · live license sales → **Open Buy License page**). School users do not see it on the sign-in screen, in the menu, in Admin Settings or on the Activation screen; they enter the key they received from the developer. On the Buy License page the buyer picks a plan, types the exact scope name, name, email and phone, then pays with Paystack.
6. The server checks the payment and makes the key. The key is shown in the page, filled into the activation form where there is one, and the buyer presses **Activate this computer**. The server also tries to send the key by email, SMS and WhatsApp. If the server is not reachable or a key is missing, the Pay button stays locked so a buyer cannot pay without getting a key.
7. Developer Console → **Paystack sales**: enter the same value as `DEVELOPER_ADMIN_KEY` in the **Developer admin key** field in the vault, save, then press **Load sales**. Only the developer account can open this page. Buyers never see the secret key or the admin key.
8. BulkSMSGH status: the SMS sender uses the real BulkSMSGH gateway `https://clientlogin.bulksmsgh.com/smsapi` with `key`, `to`, `msg` and `sender_id` (GET). BulkSMSGH answers with JSON; code `1000` means sent, and the app shows a clear reason for errors such as `1003` (no credit), `1004` (bad API key) or `1006` (sender ID not approved). To turn SMS on: log in at `https://clientlogin.bulksmsgh.com`, buy an SMS bundle, open the developer/API page to copy the API key, and set `BULKSMSGH_API_KEY` on Vercel (plus `SMS_SENDER_ID=Shacomputec`, approved in BulkSMSGH). SMS stays off until the API key is set; email and WhatsApp still send. Check delivery in the SMS Center message log.
9. Paystack account email note: a Paystack receipt goes to the paying email. The default Resend sender `onboarding@resend.dev` only sends to the Resend account owner email until you verify a domain in Resend. Verify a domain and set `EMAIL_FROM` to email buyers. The Twilio account is still on Trial, with no phone number or WhatsApp sender, so WhatsApp uses the Twilio sandbox sender `+14155238886`; recipients must join the sandbox first. To send from `+233530941750`, upgrade the Twilio account, create a WhatsApp sender for that number in Twilio Console (Messaging → Senders → WhatsApp Senders → Create new sender, Facebook login and OTP check), then set `TWILIO_WHATSAPP_FROM=whatsapp:+233530941750` on Vercel and redeploy.
10. The online license check is honest but not tamper-proof: the app still checks keys offline with a fixed checksum, so a skilled person who controls the computer can change browser code. Server-side payment checks stop fake Paystack payments, not local code changes.

### Published on Freebuff Sites

The app and the payment API are already published here:

- Production: `https://sunrise-school-manager-4odb4g.freebuff.site`
- Preview: `https://sunrise-school-manager-4odb4g-preview.freebuff.site`
- The Worker code is in `worker/index.mjs`. It serves the built app and these routes: `/api/paystack-config`, `/api/paystack-verify`, `/api/paystack-sales`, `/api/license-issue`, `/api/send-message`.
- The site ID is kept in `sites.json`, and the deploy manifest is `sites.manifest.json`.

To turn on payments, open **Sites → Secrets** for the production environment and add:

| Secret name | Value |
|---|---|
| `PAYSTACK_PUBLIC_KEY` | Live Paystack public key (`pk_live_...`) |
| `PAYSTACK_SECRET_KEY` | Live Paystack secret key (`sk_live_...`) |
| `DEVELOPER_ADMIN_KEY` | A long private value for the sales list and manual key signing in the Developer Console |
| `LICENSE_SIGNING_PRIVATE_KEY` | Private ECDSA P-256 JWK that signs SCC2 license keys. Keep it only on the server. |
| `RESEND_API_KEY` (optional) | Resend API key for email delivery of the key |
| `EMAIL_FROM` (optional) | Verified sender, for example `Shacomputec <sales@your-domain>` |
| `BULKSMSGH_API_KEY`, `SMS_SENDER_ID`, `SMS_ENDPOINT` (optional) | SMS delivery of the key |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` (optional) | WhatsApp delivery of the key |

The app now sends license checks, key delivery, developer sign-in and device checks to the live Vercel website (`https://shacomputec-skulflow.vercel.app/api/...`); the hosted worker keeps the admission, website, lesson-share and cloud sync routes. Open `https://shacomputec-skulflow.vercel.app/developer-console` as the developer, press **Check server status**, and confirm the Paystack rows, **License signing key** and the **Delivery readiness** rows (Email, WhatsApp, SMS, MTN key). The delivery keys (`RESEND_API_KEY`, `EMAIL_FROM`, `BULKSMSGH_API_KEY` or the WhatsApp keys) are set on Vercel, so the key goes out by email, SMS or WhatsApp at once. The Buy License window opens Paystack with card, Mobile Money, bank transfer and USSD. To make the key arrive even when the buyer closes the browser after paying, set the Paystack webhook URL in the Paystack dashboard to `https://shacomputec-skulflow.vercel.app/api/paystack-webhook`; the webhook then sends the payment to the license server, which makes the key and sends it by email, SMS or WhatsApp. Every license key works on **two devices only**; the third device is refused with a clear message. The developer account is exempt. In the Developer Console, register the developer email and password first; registration is protected and needs the same value as `DEVELOPER_ADMIN_KEY`. Later sign-ins and the developer installation need exactly the same email and password. Then enter the same `DEVELOPER_ADMIN_KEY` in the vault field **Developer admin key**, save, and press **Load sales**. Do not paste secret keys in chat.

To deploy a new build to Sites, run `bun run build`, then deploy `sites.manifest.json` to the preview environment first. Publish production only when the preview checks pass.

## 4. School API setup (each school uses its own keys)

Go to **Administration → SMS Center & API Settings** as an admin or head teacher. Two tabs:

**API settings tab**
1. **Gateway URL**: after deploying, enter `https://your-school-site.vercel.app/api/send-message` (or `/api/send-message` on the same site). This is required for sending.
2. **Gateway key**: optional; must match `SEND_GATEWAY_KEY` on the server.
3. **Email**: from name, from email, Resend API key (`re_...`) — or set the keys on your own server instead.
4. **SMS**: BulkSMSGH endpoint, API key and sender ID.
5. **WhatsApp**: Twilio Account SID, Auth Token and WhatsApp from number.
6. **Online payment (school fees)** is not set on this tab. Go to **Admin Settings → School fees payment · Your Paystack** (admin only). Enter the school's own Paystack public key (`pk_test_...` or `pk_live_...`) and, if wanted, its secret key (`sk_test_...` or `sk_live_...`). With the secret key saved, each school-fee payment is checked with Paystack before it is recorded. These keys stay on this computer only. The app's live Paystack keys for license sales are never used for school fees. Never share or paste the secret key in chat.
7. Press **Save API settings**. Settings stay in this browser for this school (`sunrise.integrations.v1`).

**Send message tab**
1. Pick a channel: SMS, Email, WhatsApp or Call / callback note.
2. Pick recipients: staff, parents/guardians, or one custom recipient (use custom for a buyer receipt).
3. Pick people with a contact for that channel. Send. The message log shows Sent or Failed and the gateway answer.
4. The gateway URL must be reachable from the browser. Keys sent with a message go only to the gateway URL you saved.

## 5. Shacomputec AI and languages

- **Free AI is on by default, with no key, on a daily basis.** Every user gets full live AI for 2 hours every day on each device (web browser and desktop app). No sign-up and no questions are asked. The first AI request of the day starts the day's window, and the window resets each day at midnight (UTC, the same as Ghana time). Chat, exam papers, PDF/Word question extraction (with diagrams), notices, report comments, BECE/WASSCE readiness advice, AI Teacher Assistant, AI Insights and every "Write with AI" button use the same free daily access. The server signs a token with the day and sends it in the `X-Trial-Token` header; after 2 hours on the same day the gateway answers 403 `TRIAL_ENDED` and the app stops the free AI on that device for the rest of the day. The next day starts a new 2-hour window. A user can add their own key or the developer can set a server key to continue on the same day. The developer account (`developer` role) uses live AI without a daily time limit on any device. Change the daily hours with `AI_TRIAL_HOURS` (1 to 24) and the signing secret with `AI_TRIAL_SECRET` in Vercel → Environment Variables.
- The free pool uses public free AI services with no key: Vireonix and flm for text, and VLM Run (`qwen/qwen3.5-0.8b`) for pages, scans and diagrams. The gateway tries the next service when one is busy. These services have fair-use limits for the computer that calls them (one school network shares the limit), and prompts pass through those third-party services, so do not send private data. When the free pool is busy, the app shows a short message; the offline brain still handles school commands, school facts and maths.
- **Optional server AI key (unlimited use for the whole app).** Add `GEMINI_API_KEY` (free key from Google AI Studio, reads pictures), `OPENAI_API_KEY`, `ARK_API_KEY` (BytePlus ModelArk) or `OPENROUTER_API_KEY` in Vercel → Environment Variables, then redeploy. `AI_API_KEY` with `AI_BASE_URL` and `AI_MODEL` works for any OpenAI-compatible provider. When a server key is set, the gateway uses it instead of the free pool and the daily window does not apply. The key stays on the server; the browser and the desktop app never see it.
- The server endpoint is `GET/POST /api/ai`. `GET` shows `ready`, `provider`, `model`, `vision`, `free` and `trialHours`. Every AI feature in the app uses this gateway with the same access. Scanned PDFs and diagrams need a model that reads pictures (`vision` true); the free pool reads them with VLM Run.
- Each user can also add their own key in **Shacomputec AI → Your own AI key (optional)**; that key stays in the browser only (`shacomputec.ai.config.v1`), is used before the free or server AI, and has no daily time limit.
- The gateway allows 180 requests per 10 minutes for each computer. A school with many computers can change `RATE_LIMIT` in `api/ai.js` if needed.
- Choose a language in the top bar, the login screen or the Shacomputec AI header: English (default), Twi, Fante, Ewe, Ga, Dagbani, Dagaare, Gonja, Kasem, Nzema or Hausa. The whole app text changes to that language and the choice is kept on this browser. Choose English to go back. Some sentences are translated word by word, so a few words stay in English. A native speaker should check the translations.

## 6. Windows desktop app (offline and online) and automatic sync

The desktop shell is in `electron/`. It serves the built `dist/` folder from a local `localhost` address, so every page works with no internet. Online features (live AI through the website's `/api/ai`, Paystack, SMS gateway, online sync) need internet.

Commands (in the project folder on Windows):
```
bun install
bun node_modules/electron/install.js   # only if node_modules/electron/dist/electron.exe is missing
bun run build
bun run desktop:start        # test the desktop window
bun run desktop:build        # makes the Windows installer in release/
```
- The installer is an NSIS setup file. Users can pick the install folder (for example on drive C:). The desktop app uses a stable ID made from the Windows machine ID to bind each license to that computer. The installer asks **School Administrator** or **Developer**. School Administrator needs no credentials and installs and opens normally. Developer asks for the developer email and password saved in the system at first start; wrong details show **Access denied** and the app does not open. The choice is saved in `HKCU\Software\Shacomputec\SkulFlow` (`InstallRole`). The installer makes a desktop and Start Menu shortcut with the Shacomputec developer icon (`electron/developer-icon.ico`). All app files are inside the installer; users install no extra plugins.
- The desktop app stores its local copy in its own app data folder, so it stays after app updates. It still needs sign-in and a trial or license on that computer.

### Offline and online sync guide (Basic School and SHS)

1. **Turn on auto sync on each computer.** Sign in as admin or developer. Open **Admin Settings → Online save and auto sync**. Enter the school sync code and secret passphrase, then press **Turn on auto sync**. Use the same code and passphrase on every computer and on the website. One code covers both Basic School and SHS in the same school file.
2. **Work offline normally.** With no internet, open the installed desktop app and use every module (attendance, scores, SHS SBA, WASSCE results, fees, reports and so on). Every change saves on that computer at once. The card shows **Offline · waiting to sync** (or **Waiting to sync**).
3. **Internet returns.** Keep the app open, or open it again. The app uploads waiting changes automatically and checks the online copy every 45 seconds. Press **Sync now** to check at once. The badge changes to **Synced**.
4. **Use another computer or the website.** With auto sync on, that device downloads a newer online copy automatically. If both copies changed, they are joined: this computer's offline changes win for the same record, and records added online are kept. No record is dropped because a device was offline.
5. **Deletes sync too.** The app keeps hidden change times and delete markers inside the encrypted school file. A record deleted on one computer is removed on other computers after sync. If another computer edited that same record while offline, the app keeps that offline edit and uploads it instead of losing it. Old records and offline edits from an earlier app copy are also kept when records are joined. Each record keeps its real edit time and each delete keeps its real delete time after a merge. The app never marks every record as new during a join, so later edits on other computers still win or lose correctly.
6. **Who can sync.** Auto sync is configured by an admin once on that computer. After that, any signed-in staff member on that computer uploads changes automatically. Staff cannot see the sync passphrase in the app.
7. **What is saved online.** The online copy is the main school file for sync between the desktop app, the website and other computers. Records are encrypted on the device with AES-GCM and a key derived from the passphrase (PBKDF2). The server stores only encrypted text and cannot read it. The passphrase never travels to the server. If the passphrase is lost, the online copy cannot be opened again.
8. **Reset warning.** Do not press **Reset all data** while changes are waiting to upload. Press **Sync now** and check for **Synced** first. Use the manual **Upload to cloud** and **Download and replace** buttons only for repairs; auto sync handles normal daily work.
- The same guide is inside the app at **System Tutorials → Offline and online sync**.
- **Staff fingerprint attendance:** a teacher opens **My Attendance (Fingerprint)** in HR Management. They set up a fingerprint on each device, then touch the sensor to record reporting, movement and leaving times. It uses the device's built-in fingerprint, face or screen-lock check (WebAuthn). The app stores only a credential link on that device and the times, never fingerprint data. Admin and head teachers see the times in **Teacher Attendance**. On that page, admin or head can click **Edit times** to correct a reporting time, leaving time, or movement time. A device needs a fingerprint sensor or screen lock, and the page must be opened on the https site or the installed desktop app.
- Status: the installer is built at `release/SkulFlow by shacomputec Setup 1.0.0.exe`. The unpacked app starts and loads its local page. The shortcuts use the bundled Shacomputec developer icon. The installer is **not signed**, so Windows SmartScreen may show a warning.
- `bun run desktop:build` uses `scripts/desktop-build.cjs` and `scripts/desktop-pack.cjs`. They run electron-builder with Electron's own Node because Bun crashes electron-builder and this computer has no Node.js. Exe signing and edit is off (`signAndEditExecutable: false`) because the signing tool download fails without admin rights.
- Automatic updates: the shell does not yet include `electron-updater`. To add it, add a publish provider, use `electron-builder` update files, and call `autoUpdater.checkForUpdatesAndNotify()` when online. `updateFeedUrl` in the developer vault is ready for this.

## 7. GitHub, Vercel and updates

- The folder is a local Git repository on branch `main`. It is linked to the Vercel project `shacomputec-skulflow`, live at https://shacomputec-skulflow.vercel.app. Production has `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY`, `DEVELOPER_ADMIN_KEY`, `LICENSE_SIGNING_PRIVATE_KEY` and `VITE_LICENSE_API_URL` set from `.env.local`.
- Auto deploy: `.git/hooks/post-commit` runs `vercel --prod --yes` after every commit, so each update goes live at https://shacomputec-skulflow.vercel.app. The log goes to `.git/vercel-deploy.log`. To deploy by hand, run `bun run deploy`. To also keep the code on GitHub, add a remote and run `git push -u origin main`.
- The hook is in `.git/hooks`, so it works on this computer only. On another computer, install the hook again or run `bun run deploy` after each update. Build: `bun run build` (or `npm run build`), output `dist`, framework Vite; `vercel.json` keeps client routes working and includes the `api/` functions. For the Freebuff Sites copy, run `bun run build` and deploy `sites.manifest.json` again. Desktop users get new code only after a new installer is built and installed until `electron-updater` is added. Do not push until you have rotated the exposed keys.
- The desktop build reads the live license API from `.env.production` (`VITE_LICENSE_API_URL=https://sunrise-school-manager-4odb4g.freebuff.site/api/paystack-verify`). If the site address changes, update that value, then run `bun run desktop:build`.

## 8. Android / mobile app

The app is a normal web app, so it can be wrapped with Capacitor:
```
bun add @capacitor/core @capacitor/cli @capacitor/android
npx cap init "SkulFlow by shacomputec" com.shacomputec.skulflow --web-dir dist
bun run build
npx cap add android
npx cap sync android
npx cap open android
```
Then build the APK or AAB in Android Studio. All pages work offline after install. A signed release build needs your own keystore. The Android build was **not made or tested** here (no Android SDK in this session).

## 9. School website and landing page (hybrid: manager + school website)

- The site root `/` shows the SkulFlow landing page. A visitor first chooses the system (SkulFlow), then chooses a level (**Basic School** or **Senior High School**), then sees the landing page for that level. Staff sign in at `/login` with the **Login** button on the landing page. The same chooser and landing page are on `/site`. The chosen level is kept in this browser (`skulflow.portal.level.v1`) and is used again on the sign-in page. Staff can change it on the sign-in page.
- **Two management systems:** the chosen level opens only that level's management system, with all the daily pages (Students, Classes, Scores, SBA, Attendance, Fees, Timetable, Reports, Promotion, Teachers, Settings and so on). Basic School shows KG, Primary and JHS records and the BECE pages. Senior High School shows SHS 1 to SHS 3 records and the WASSCE pages. The full school file stays saved; a page never shows the other level's classes or students. The sidebar shows the active system name.
- **Senior High School (SHS) pages:** **WASSCE Results** records the real WAEC grades (A1 to F9) for SHS 3 with the 3C+3E aggregate and certificate status; **Mock WASSCE** grades practice scores; **WASSCE Grading** shows the A1 to F9 grade scale from term marks; **WASSCE Readiness (AI)** estimates readiness from marks, attendance and conduct. SHS report sheets use WASSCE letters and the WASSCE grading scale.
- On first sign in to the SHS system with no SHS classes, press **Add SHS classes** on the Dashboard or Class Management. It adds SHS 1A to SHS 3C: stream A is Science, stream B is Business and stream C is General Arts. Each class gets its core subjects, electives (Physics, Chemistry, Biology, Elective Mathematics, Financial Accounting, Business Management, Economics, History, Literature in English, Government, Geography, Christian or Islamic Religious Studies, Technical Drawing, Woodwork, Metalwork, Applied Electricity, Auto Mechanics, Food and Nutrition, Clothing and Textiles, General Knowledge in Art), one Ghanaian language and a timetable. In **Edit Class** the school office can change a class's programme and elective subjects.
- The landing page has: header with logo, name, motto and links (About Us, Academics, Admissions, School Life, News & Events, Gallery, Contact Us, Portals, Login); hero with a photo or slideshow, welcome text, mission and buttons (Apply for Admission, Explore Our School, Access Portal); quick access cards (Students, Parents, Teachers, Administration, Admissions, Check Results); About with history, mission, vision, core values and head teacher message; Leadership & Staff; Academics & Curriculum; Admissions steps; School Life; News & Events; Photo Gallery; Contact with map, opening hours and social links; and a footer with quick links, admission links, Privacy policy, Terms of use and the developer credit. The Basic School layout uses bright green and gold colours; the Senior High School layout uses navy and gold.
- Sign in as admin or head teacher. Open **Administration → School Website**.
- Change the school level, opening hours, tagline, home headline, welcome text, about text, school history, mission, vision, core values, head teacher name and message, leadership team, admissions message, contact details, Facebook, Instagram, WhatsApp, the big home page photo and the photo gallery (up to 8 photos). Tick or untick notices, events, the gallery and the teacher list. Press **Save changes**.
- Press **Preview website** to see the copy on this computer. The preview link ends with `?preview=1`; visitors do not use it.
- Press **Publish website** to put the public website on the server. It goes live at `/site/<address>` on the website copies (Freebuff and Vercel). The server keeps it in the `sites` table in the D1 database (`/api/site-publish` and `/api/site-get?slug=...`).
- Only public facts go to the server: school name, motto, logo, website text, contact details, counts of pupils, teachers and classes, class and subject names, notices and upcoming events. Scores, fees, attendance and pupil records are never sent.
- The first publish claims the address with a private key kept only in that browser (`shacomputec.website.key.v1`). Use the same browser to update or remove the website. To update from another browser, open **Update this website from another browser** in School Website, press **Copy key** in the first browser, paste it in the other browser and press **Keep key in this browser**. If another copy already uses the address, choose another address in School Website. If the publish key is lost, the developer can clear the claim: POST `/api/site-publish` with header `Authorization: Bearer <DEVELOPER_ADMIN_KEY>` and body `{"slug":"<address>","reset":true}`, then publish again from School Website to claim a new key.
- **Remove from the public link** deletes the server copy. The website stays on this computer as a preview.
- The public link opens without sign in: `https://<site>/site/<address>`. On the desktop app, the public link opens the live website, and the preview shows the copy on that computer.
- The school website uses the same dynamic content as the records: pupils, teachers, classes, subjects, notices and calendar events update the website when you publish again.

## 10. Admission management (online and printable)

- The admission portal opens on the published school website address: `/admissions/<address>`. Visitors pick **Basic School** or **Senior High School**. It needs no sign in. Publish the school website first (section 9).
- Each level page shows three ways to apply: **Online Admission Application** (fill the form on the website, save progress on this device, preview and download the completed A4 form, then submit online), **Download & Fill by Hand** (download and print the official A4 admission form, fill it with a pen, then upload photos or a scanned PDF of every page), and **Upload Completed Form** (upload the completed form and other documents, then get a reference number).
- **Passport photograph:** the online form needs the applicant's passport photograph before it can be submitted. The upload is required for Basic School and SHS and is printed on the A4 form. In the management system, the passport picture on a student record is optional; the school office can add, change or remove it later in **Student Management → student profile**.
- **Official admission form:** the standard A4 form has two pages and every admission field: school logo, name, motto, address and contact details, academic year, application reference number, passport photograph box, applicant details, tick boxes for gender and class (and for SHS: programme, core subjects, plus every programme and its elective courses), parent or guardian details, academic history, medical information, declaration, parent and applicant signature lines, and a school-use section with decision boxes and a stamp area. It prints at A4, 100% size, with page numbers.
- Sign in as admin or head teacher. Open **Admission Management**. Tabs: **Applications**, **Documents**, **Settings & Capacity**, **Official Admission Form**.
- **Open and lock admissions:** the bar at the top of **Admission Management** shows each level as **Open** or **Locked**. Press **Lock admissions** to stop new applications, or **Open admissions** to allow them. The change saves at once. Locking does not change existing applications or documents. You can also switch a level open or closed in **Settings & Capacity**.
- **Settings & Capacity:** open or close admissions for each level, set the academic year and the deadline, set the capacity of each class (vacancies = capacity minus approved applications), edit requirements and instructions, the reporting date and time, the offer note, the SHS core subjects, and the SHS programmes and elective courses the school offers (switch off what the school does not offer, edit courses one per line). Press **Save settings** to put them on the portal.
- **Official Admission Form:** press **Preview / download standard form** to download or print the standard two-page A4 form built from the school settings. The school may also upload its own printed form as a PDF (8 MB maximum, one for Basic School and one for SHS). Parents download the school PDF instead of the standard form when one is uploaded. A blank template is not made: the standard form always carries every admission field.
- **Online forms arrive automatically, and import only after approval:** when an applicant files the online form, it goes to the admission server and appears in **Admission Management** as **Pending** on its own. The page checks for new applications every 12 seconds and when you return to the page, and shows a notice with the new Basic School and SHS applications. Pending, rejected and waitlisted forms do **not** enter Student Management. When an admin or head teacher marks an online application **Approved**, the applicant is added on its own to **Student Management** for Basic School or SHS with the reference number as the admission number, guardian details, date of birth and passport photograph. The class is matched by the class applied for; if it does not exist yet, the app creates it. The same reference imports only once. Manual uploads stay in Admission Management and are added by hand.
- **Applications:** filter by method (online or manual), level, status and text. Open an application to see the applicant profile, passport photograph, uploaded documents (preview, download, mark verified), change the review status (Pending, Under Review, Corrections Requested, Approved, Rejected, Waitlist) with a note, see the history, and download the filled form as an A4 PDF for every application (online and manual). Corrections requested shows your note to the applicant, who can upload corrected documents with the same reference number.
- **Save and print:** on the Applications tab, **Export Excel (.xlsx)** saves every application that matches the current filters as a real Excel workbook (two sheets: formatted table and raw data, all applicant details, guardian details, medical notes, documents and history). **Export CSV** saves the same list as CSV. **Print / PDF register (A4)** shows the list on A4 pages (26 rows per page) with Download PDF and Print buttons, school heading and signature lines.
- **Developer access:** the developer can open **Admission Management** for the signed-in school, and **Developer Console → Admission records · all schools** lists every school with an admission portal and every application. Enter the developer admin key in the vault (`DEVELOPER_ADMIN_KEY`), press **Load admission records**, then **Export Excel (.xlsx)**, **Export CSV** or open one school's records. The developer server route is `/api/admission-developer`.
- **Status and admission letter:** the applicant checks the status at `/admissions/<address>/status` with the reference number (`SKF-<year>-<code>`) and the guardian phone number. Approved applicants download the admission letter (A4 PDF). The school office key is the same private publish key kept in the browser that published the website (`shacomputec.website.key.v1`); without it the Admission Management page asks you to publish the school website first.
- Admission records are stored on the server in the D1 tables `admission_schools` and `admission_applications`; uploaded documents and school form PDFs are stored in the R2 storage binding `FILES`. Uploads accept PDF, JPG, JPEG and PNG only (file type is checked from the file contents), up to the size limit set in Settings, with 14 files per upload. The office browser also keeps a backup of the last saved settings and application list (`skulflow.admissions.backup.v1.<address>`). If the server cannot be reached, Admission Management shows that saved copy with a warning until **Refresh** loads the server copy again. A browser with the publish key can load the saved admissions even if the school website was published on another computer.
- **Developer credit on printouts:** every printed page, PDF and A4 sheet ends with the system name and motto (SkulFlow by shacomputec · Hard Works Never Fail), the developer email, the contact phone number and the system ID (`SKF-SHACOMPUTEC-001`).
- The public link is `https://<site>/admissions/<address>`. Links to it appear on the school website (Apply for Admission, Admissions card and footer).

## 11. Checks to do before release

- Sign in as developer and as admin. Confirm only the developer sees Developer Console and the Paystack sales list.
- Open `/buy` without signing in. Confirm it does not show the Buy License page. Confirm admin and head teachers do not see Buy License in the menu, Admin Settings or the Activation screen, and that `/buy` sends them back to the dashboard.
- Sign in as developer, open Developer Console → Paystack · live license sales → **Open Buy License page**. Confirm the Buy License page shows plans and that the Pay button is locked while the payment server is not ready.
- With live or test keys in Vercel, make one small test payment from `/buy`. Confirm the key appears, press **Activate this computer**, and confirm the app shows the license as active.
- In Developer Console, press **Load sales** with the developer admin key. Confirm the test payment appears and the amount matches the plan.
- Make one key in Developer Console, activate it in Admin Settings with the exact scope name, then test a wrong scope name (it must fail).
- As admin/head, confirm **SMS Center & API Settings** appears and **Developer Console** does not.
- Print and export PDF on a few report pages (A4, front only).
- Rotate every key that was shared in chat, then set the new values in Vercel and in the developer vault.
