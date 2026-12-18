# OWNOVA – Make Own Your Future..! Our Support..!!

Resume builder website + Android app.

- **27 templates**, **18 of them ATS-friendly** (marked "ATS ✓", with their own filter in the gallery):
  Harvard, Nordic, Metro, Ledger, Monarch, Slate, Fresh, Pinnacle, Scholar, Swiss, Vertex, Horizon, Banker, Chrono, Essence,
  Classic, Minimal, Compact, plus the creative ones (Aurora, Timeline, Coder, Elegant, Bold, Infographic, Corporate, Modern, Executive).
  Add a template by adding it to `public/templates.js` and `public/templates.css`. The server picks it up automatically.
- **PDFs are made on the server with headless Chrome (Puppeteer):** real, selectable text that ATS software can read,
  the same fonts and colours as the preview, and the server refuses unpaid downloads (no browser-side bypass).
- Skills and languages take an optional level 1-5 (`React:5, SQL:3`), shown as rating bars or dots in the templates that support it.
- Anyone can download the Android app from the website ("Download Android app" button, served from `dist/MakeItOwnResume.apk` at `/download/app`).
- Users sign up, pick a template and fill in all their details:
  personal info, photo, profile, experience, education, projects, skills, certifications, languages, hobbies,
  personal details (DOB, gender, nationality, marital status, address) and declaration.
- **Every section heading can be renamed** (e.g. "Experience" → "Work History"), and users can add **custom sections** with their own name.
- Building and preview are free; the preview has a watermark.
- **Payment happens on the Download button:**
  - **₹50**: unlocks one version of that resume. Edits are free until the first download; that version can be downloaded again for free, but changes after the download need a new payment
  - **₹199**: pass (length set in Settings): unlimited edits, **2 downloads per day** (Settings → *Pass downloads per day*; 0 = no limit). Re-downloading the same version on the same day doesn't count; the count resets at midnight India time. Admins are not limited, and a resume bought separately for ₹50 doesn't use up the pass
- **Every payment is a UPI payment** (Google Pay, PhonePe, Paytm, BHIM or any UPI app), in one of two ways:
  - **QR to your own UPI ID** (Admin → Settings → *UPI payments*: ON/OFF switch, UPI ID, name customers see). The customer scans the QR, pays, enters the UTR, and an admin accepts it in *Approve payments*. `HOUSE_UPI=1`, `HOUSE_UPI_VPA`, `HOUSE_UPI_NAME` in `.env` are only the starting values.
  - **UPIGateway** (when the switch above is OFF and an API key is saved): the download unlocks automatically, no admin approval.
- The admin can also give a 15-day pass by hand (e.g. cash) or end one, in the Users tab.

## Education (courses inside the app)

`#/learn` teaches inside the app: no outside website is needed.

| Group | Courses |
|---|---|
| English course | Primary to Medium, Medium to Advanced, Primary to Advanced (grammar, speaking, communication skills, confidence and motivation) |
| Software testing | Manual testing, Automation testing (Selenium, Java, TestNG), ISTQB Foundation, Playwright with TypeScript, Postman and API testing |
| Programming and IT | Java, Python, JavaScript, SQL, HTML, OOPs concepts, Unix and shell scripting |
| Cloud and DevOps | AWS Cloud, DevOps (Git, Docker, Kubernetes, Terraform, CI/CD) |
| Banking and finance | Banking domain: payments, LOS and LMS |
| Electrical and electronics | PLC and HMI programming |
| Mechanical engineering | CAD and engineering graphics, Mechanical engineering and mechanics, Mechatronics |

- Each lesson has an explanation, an example (English lessons can be read aloud), a practice task and a 3-question quiz. All three right finishes the lesson; the answers are checked on the server.
- A finished course gives a **certificate of completion** (PDF). It is this site's own certificate, not one from ISTQB, Oracle or another board, and the certificate says so.
- The first 3 lessons of every course are free. The rest opens with credits (one price for all courses: Control panel > Career tools > "A full course in Education", default 5, 0 = free) or with a membership. One payment opens all three English courses.
- With the AI writer on, every lesson has "Ask the tutor" (5 questions a day, 40 for members).
- The lessons are plain JSON files in `server/courses/` (one per subject). To change or add lessons, edit the file and restart the server.

## Career tools, credits and membership

After login the customer's home is a career hub: a 7-step "job-search journey", follow-up reminders and the tools.

| Tool | What it does | Default price |
|---|---|---|
| ATS score checker | Scores a resume out of 100 the way company software reads it, lists what to fix, and matches keywords of a pasted job description | Free |
| Cover letter | A letter for a company and role, written from the resume; editable, copy, PDF | 2 credits |
| LinkedIn profile | Headline options, About, experience and skills, ready to paste | 2 credits |
| HR emails | 10 kinds: application, follow-up, thank-you, accept, negotiate, decline, resign, referral, later joining date, ask about openings | 1 credit |
| Interview practice | Free question bank by job family with tips and saved answers; a personal pack of questions from the customer's own resume | Bank free, pack 2 credits |
| Skill up | The customer writes what they want in their own words (or pastes a job advert). The app works out the job and the level, compares it with the resume and plans up to 6 skills, missing ones and advanced levels of existing ones: what to learn, a practice project, a resume line, an interview question and links to free lessons. Steps are ticked off and saved | 2 credits |
| Job tracker | Board with 5 stages, follow-up dates and reminders, links to the tools for each job | Free |

- **Credits:** a new account gets 10 free credits. A credit pack (50 credits, ₹49) adds more. Every change is in the customer's credit history.
- **Membership** (₹149 for 30 days, ₹999 for 365 days): every tool unlimited, resume downloads with no daily limit, and premium templates.
  It is a one-time UPI payment through the same payment flow as a resume; nothing renews or is charged automatically.
- **Premium templates:** chosen by the super admin. Everyone can build and preview with them; only members can download them.
- **Admins:** Control panel → **Career tools** shows usage per tool, members, money from credits and membership, and the latest activity.
  A super admin changes every price and switch there. In **Users**, an admin can give or take credits and give or end a membership.
- **AI writer (optional):** without a key the tools use the built-in writer in `server/career-write.js` (free, instant, nothing leaves the server).
  Paste a Claude API key in Control panel → Career tools → *AI writer* (or set `ANTHROPIC_API_KEY`) and the letters, profiles, emails and
  interview answers are written by Claude (`server/ai.js`); the built-in writer stays as the fallback. Only work history is sent to the AI:
  never the phone number, email, address, date of birth or photo. Each AI use costs money on your Claude account.

Code: `server/career.js` (routes, credits, membership), `server/career-write.js` (the engine), `public/career.js` and `public/career.css` (the screens).

## Run the website

```bash
cp .env.example .env      # set ADMIN_PASSWORD (and optionally UPIGATEWAY_KEY)
npm install
npm start                 # http://localhost:4000
```

Admin login: the ADMIN_EMAIL / ADMIN_PASSWORD from `.env`. The password is never printed in the log.
Without ADMIN_PASSWORD, a local run saves a random one in `data/initial-admin-password.txt` (log in, change it, delete the file);
on a live site (`NODE_ENV=production` or Render) no admin is created until ADMIN_PASSWORD is set.
Data is stored in `data/app.db` (SQLite), or in `DATA_DIR` if set. Back up this folder.

Needs Node.js 22.13 or newer (it uses the built-in `node:sqlite`).

## Admins and the super admin

- The first admin account (from `ADMIN_EMAIL` / `ADMIN_PASSWORD`) is the **super admin**.
- **Admin panel → Admins** (super admins only): create admin logins. Either set a password, or leave it empty to email
  a set-up code. Change someone between **Admin** and **Super admin**, or **Remove access** (deletes that admin login).
- **Admins** can see all payments, manage users, give passes and send reset emails.
- **Super admins** can also manage admins and change **Settings**.
- Safety rules: you can't change or remove your own access, and there is always at least one super admin.

## Prices, UPI payments and business details (Admin → Settings, super admin only)

Set the **price per resume**, the **pass price**, the **pass length in days**, the **pass downloads per day**, the **UPIGateway API key** and your **business details**.
Changes apply immediately to the payment page, the home page pricing and the FAQ.
The `PRICE_*`, `PASS_DAYS`, `PASS_DAILY_LIMIT` and `UPIGATEWAY_KEY` values in `.env` are only the starting defaults.

## Forgotten passwords (reset code by email)

1. On the login page the user (or the admin) clicks **Forgot password?** and enters their email.
2. A **6-digit code** is emailed to that registered address. It's valid for 15 minutes, allows 5 wrong tries, and can be resent once a minute.
3. They enter the code and a new password, and they're logged in.

From **Admin panel → Users**, the admin can click **Send reset email** to email a code to any user. The admin never sees a password.

**Email setup (required to actually send mail).** Fill in the `SMTP_*` lines in `.env` (see `.env.example`).
With Gmail: turn on 2-Step Verification, create an App Password at myaccount.google.com/apppasswords, and use
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=you@gmail.com`, `SMTP_PASS=<app password>`.
Until this is set, the emails (with the code) are printed in the server console instead.

**Backup, if the super admin can't receive email:** run `npm run reset-admin -- NewPassword123` on the server.

## Build the APK

The app opens your website inside an Android shell. On phones, the PDF is saved and the Android share sheet opens (save to Files, WhatsApp, Drive…), and payments open the UPI payment page in the phone's browser (with buttons for the UPI apps).

```bash
cd mobile
npm install
bash build-apk.sh https://your-website.com     # once the site is online
# or, for testing on the same Wi-Fi:
bash build-apk.sh http://192.168.x.x:4000
```

Output: `dist/MakeItOwnResume.apk`. Needs JDK 17 and the Android SDK (`~/Android/Sdk`, platform 34).

This is a debug-signed APK for installing directly. For the Play Store, create a release keystore and run `./gradlew bundleRelease` in `mobile/android`.

## PDF engine

`npm install` downloads a copy of Chrome for Puppeteer (about 150 MB, into `~/.cache/puppeteer`).
On a bare Linux server you may also need Chrome's system libraries. On Debian/Ubuntu run
`npx puppeteer browsers install chrome --install-deps`. The server needs internet access to load the Google Fonts used in the PDFs.

## UPI payments (UPIGateway)

Customers pay with any UPI app, the money goes straight to your own UPI / bank account, and their download unlocks within seconds. Nobody approves anything by hand. UPIGateway is the only way to pay; without its API key, the payment page says payments aren't available yet.

1. Create an account at **upigateway.com** (Create Account, or https://portal.ekqr.in/auth/register) and choose a plan. UPIGateway charges a plan fee, not a cut of each payment.
2. In the portal, connect the UPI merchant account you want paid into (follow their on-screen steps).
3. Copy your **API key** from the portal (its API / developer section; their API documentation is inside the portal too).
4. Admin panel → **Settings** → *UPI payments (UPIGateway)*: paste the API key and save.
5. In the portal, set the **Webhook URL** to the address shown in Settings: `https://your-site/api/upigateway/webhook` (recommended; payments also confirm without it).

How it works:
- The customer enters their mobile number (UPIGateway needs one for every payment; it is remembered for next time) and presses **Pay with UPI**.
- **Website:** UPIGateway's payment page opens in a new tab with a QR code to scan with any UPI app. **Android app:** it opens in the phone's browser, with buttons for the UPI apps.
- The pay page asks the server every 4 seconds; the server asks UPIGateway's `check_order_status` API, and the order unlocks only when UPIGateway says `success` for **the exact amount** of that order.
- The webhook isn't signed by UPIGateway, so the server never trusts what it says: it only uses it as a signal to check the status API.
- After paying, the customer's browser comes back to `/pay/done`, which says "Payment received" and links back to the download.
- The payment reference is the bank UTR (UPI transaction ID). Payments show in Admin → Payments as "Paid by UPI via UPIGateway from name@bank".

**Test payments without money (mock mode).** Put `UPIGATEWAY_MOCK=1` in `.env` and restart. No account or key is needed:
a fake payment page opens with **Pay successfully** / **Fail payment** buttons, and the real status checks and unlock code run as normal.
The mock forgets its orders when the server restarts. **Remove `UPIGATEWAY_MOCK` before going live.**

The API key is never sent to the browser. To turn payments off, tick *Turn UPI payments off* in Settings.

## Publishing on Google (Search)

Already built in:

| Google requirement | Where |
|---|---|
| Page title, description, canonical link | home page `<head>` |
| Open Graph and Twitter preview image (1200×630) | `/og-image.png` |
| Structured data (WebApplication with INR prices, Organization) | JSON-LD in the home page |
| `robots.txt` (blocks /api, /pay, /download) and `sitemap.xml` | `/robots.txt`, `/sitemap.xml` |
| Favicon (48 px .ico), PNG icons, web app manifest | `/favicon.ico`, `/icon-192.png`, `/icon-512.png`, `/manifest.webmanifest` |
| Real 404 pages (not "soft 404s") | every unknown address |
| Policy pages, linked on every page | `/contact`, `/terms`, `/privacy`, `/refund`, `/shipping` |
| Security headers, HTTPS redirect, HSTS | `FORCE_HTTPS=1` |
| Mobile-friendly, no sideways scrolling | checked at 360 and 390 px |

Steps for you:
1. Buy a domain and host the site with HTTPS (Render, Railway, or a VPS with Nginx + Let's Encrypt). In `.env`, set `SITE_URL=https://www.yourdomain.com` and `FORCE_HTTPS=1`.
2. In Admin → Settings → *Business details*, enter your real name, support email, phone and address. They appear on the Contact, Terms and Privacy pages.
3. Go to Google Search Console (search.google.com/search-console), add the property and choose **HTML tag**. Put the `content` value in `GOOGLE_SITE_VERIFICATION` in `.env`, restart the server, then press Verify.
4. In Search Console → **Sitemaps**, submit `https://www.yourdomain.com/sitemap.xml`. Then use **URL inspection** on the home page and press **Request indexing**.
5. Change the super admin password (Admin@123) before going live.

Indexing usually takes a few days to a few weeks. The resume builder screens (`#/…` addresses) are app screens and are not meant to appear in Google; the home page and policy pages are.

## Google Play Store (if you publish the app there)

- The app asks for no sensitive permissions (only internet), so it fits Play's permission rules.
- Play needs a signed **.aab**: create a release keystore and run `./gradlew bundleRelease` in `mobile/android`.
- Play Console also asks for a privacy policy URL (`/privacy`), the Data safety form (account details, resume content and purchase history are collected; payments are UPI payments through UPIGateway), and an account-deletion route (the Privacy page explains it).
- Digital purchases inside an app on Play normally have to go through Google Play Billing. Check Google's current payments policy for India before publishing a build that takes UPI payments for in-app content, or keep payments on the website only.

## Going live

1. Host the website on any Node server/VPS (Render, Railway, a VPS with pm2) behind HTTPS, with `SITE_URL` and `FORCE_HTTPS=1` set.
2. Set a strong `ADMIN_PASSWORD`, then in Admin → Settings set the UPIGateway API key and the business details.
3. Rebuild the APK with the https URL: `bash build-apk.sh https://www.yourdomain.com`.

## Limits to know

- Customers can't pay until the UPIGateway API key is entered in Settings.
- The server makes the PDF only after payment, but anyone can screenshot the watermarked preview.

## Deploy on Render

Render's own disk is wiped on every deploy and restart, so the data must live somewhere else. Two ways:

**Free: Turso cloud database (recommended on the free plan).**
1. Create a free database at https://app.turso.tech (region near your Render service, e.g. AWS US West / Oregon) and a token for it.
2. Render → Service → **Environment**: `TURSO_DATABASE_URL=libsql://<db>-<org>.<region>.turso.io` and `TURSO_AUTH_TOKEN=<token>`.
   The app then keeps all data in Turso (server/turso.js); deploys and restarts no longer lose users.

**Paid: Render persistent disk.** Add a disk at `/var/data` (paid instance) and set `DATA_DIR=/var/data`.

Also set in **Environment**:
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (8+ characters; without it no super admin is created)
- `TOKEN_SECRET`: a long random string (`openssl rand -hex 32`)
- `NODE_ENV=production`, `SITE_URL=https://<your-service>.onrender.com`
- the `SMTP_*`, `HOUSE_UPI_*` / `UPIGATEWAY_KEY` and business values you use (see `.env.example`)

The log shows a `[storage] WARNING` while neither Turso nor `DATA_DIR` is set.
