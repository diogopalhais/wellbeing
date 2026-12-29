<img alt="" src="brand/svg/icon.svg" width="72">

# Wellbeing

<a href="https://github.com/diogopalhais/wellbeing/actions/workflows/ci.yml"><img alt="CI status" src="https://shieldcn.dev/github/ci/diogopalhais/wellbeing.svg?workflow=ci.yml&mode=dark&variant=secondary"></a> <a href="LICENSE"><img alt="MIT license" src="https://shieldcn.dev/github/license/diogopalhais/wellbeing.svg?mode=dark&variant=secondary"></a> <a href="docs/deployment.md"><img alt="Self-hosted" src="https://shieldcn.dev/badge/self--hosted-1%20person.svg?mode=dark&variant=secondary"></a>

A private wellbeing tracker for one person, on your own server. You record mood, energy, stress, sleep quality, habits and a note. Sleep, exercise, steps, heart values and workouts come from Apple Health. The app then shows how they relate: a calendar with your moods and workouts, a pile of workouts to play with, and charts to explore with a finger.

<img alt="The calendar of a month with moods and workouts, the pile of workouts, and a chart with the values of one day, with invented data" src="docs/screenshots.png">

## Try it

You need Node.js 24, pnpm and Docker, which runs the local database.

```bash
pnpm install
pnpm sample   # adds 80 days of invented data and replaces what is there
pnpm dev      # http://localhost:5174, access token: dev
```

`pnpm sample clear` empties the local database. `pnpm test` and `pnpm typecheck` check the code.

## Use it yourself

1. [Deploy your own copy](docs/deployment.md): the API on Coolify, the web app on Cloudflare.
2. **Put the app on your Home Screen.** On the iPhone, open it in Safari, tap Share, then Add to Home Screen. Sign in with your `APP_TOKEN`.
3. **Import your history.** In the app, open Settings, Apple Health and import, and choose the export of the Health app.
4. **Add the iPhone Shortcut** for new sleep, workouts and daily values, as described below.

Your copy needs no change in the code. The addresses and tokens are settings.

### The iPhone Shortcut

[**Wellbeing Sync**](https://github.com/diogopalhais/wellbeing/raw/main/apps/web/public/Wellbeing%20Sync.shortcut) is ready to use. It holds no address and no token. Your copy of the app also offers it, on the Apple Health page.

1. Install the free app [Actions](https://apps.apple.com/app/id1586435171) on the iPhone. It needs iOS 26 or later. After you install it, open it once and restart the iPhone. An iOS bug hides its actions until then.
2. Open the Shortcut file on the iPhone and tap Add Shortcut. It asks two questions:
   - **The address of your API,** such as `https://api.wellbeing.example.com`, without a slash at the end.
   - **Your `HEALTH_TOKEN`,** the value that you set on your server. Do not use the `APP_TOKEN`.
3. In Settings, Apps, Shortcuts, Advanced, turn on Allow Sharing Large Amounts of Data.
4. Run it and allow access when the iPhone asks.

[The Apple Health guide](docs/apple-health.md) explains how to run it automatically and what it sends.

## How it works

```text
iPhone Shortcut ───────── HEALTH_TOKEN ─▶ API (Hono, Node.js) ─▶ Postgres
                                              ▲
Web app (static, React) ─ APP_TOKEN ──────────┘
Health export ─▶ read in the browser
```

- `apps/web`: the web app
- `apps/api`: the API, the database migrations and the Apple Health scripts

## Decisions

### One person

- **No accounts.** There is one user, so there is no sign-up, no password and no list of users. For a second person, deploy a second copy.
- **Two tokens.** `APP_TOKEN` can read and change everything. `HEALTH_TOKEN` can only send Apple Health data, so a person who takes it from the Shortcut cannot read anything.
- **No limit on attempts.** The API starts in production only with two different tokens of 32 characters or more, which nobody can guess.
- **Postgres.** It runs in its own container next to the API, and only the API can reach it. The usual tools can back it up and read it.

### Static web app, separate API

- The web app is only files, so it needs no server and has no secrets in it.
- The API accepts browser requests only from the addresses in `CORS_ORIGINS`. The web app may contact only itself and the API.
- Node.js runs the TypeScript files directly, so the API has no build step.
- **Installable, and it opens without a connection.** The device keeps the app and your latest data. Signing out removes the data.
- Changes appear at once. The browser keeps the unsent ones and sends them when the connection returns. Every change is safe to send twice.
- A new version starts when the app opens, never while you use it.

### A day is a shape

- Each day is a shape with two eyes. Mood sets the outline and the colour, energy opens the eyes, stress makes the edge uneven, and bad sleep makes the eyelids heavy.
- The outline changes together with the colour, so you can read it without seeing colour.
- Red is not used, because it suggests a warning. The scale goes from purple, through blue and green, to yellow.
- The calendar shows one answer at a time, because all four in one small shape are too hard to read. The workouts are stickers on each day. Tap a face or a sport to highlight its days.
- **Each sport and each measure has one colour,** the same on every screen. The icon always says the same, so nothing depends on colour alone.
- **Pictures before sentences.** Each workout is a ball in a pile, and a longer one is larger. Trends has one chart, and the values of all measures follow your finger. With reduced motion, nothing falls or travels.
- Animations stop when the device asks for reduced motion.

### Apple Health

- **A Shortcut for new data, because a web page cannot read Apple Health.** A separate iPhone app would need Xcode and a paid developer account, or a new installation every 7 days.
- **The public Shortcut asks for your address and token** when you add it. So one file works for everyone, and nobody needs a Mac.
- **You start it yourself.** Health is locked while the iPhone is locked, so a Shortcut at a fixed time often fails. It sends the last 7 days each time, so a missed run repairs itself.
- **Health data is read-only in the app.** Apple Health is the only source, so the two can never disagree. How well you slept stays a question, because Health does not know it.
- **You can see what arrived.** The Apple Health page shows the received lines and explains data that it cannot read.
- **A night belongs to the day you wake up.** It runs from 18:00 to 18:00. Time awake in bed does not count.
- **Two devices count once.** An iPhone and a Watch both record the same walk. Where their entries overlap, only the higher one counts, so totals can differ a little from the Health app.

### Workouts and routes

- **New workouts come through the free [Actions](https://sindresorhus.com/actions) app.** Shortcuts has no action that reads workouts, and this app adds one. It gives the type, the times, the calories and the distance. Its code is not public, so you trust its developer. Without it, new workouts come only from a new export.
- **The export adds the rest:** GPS routes, heart rate, zones, climb and the time without pauses. A workout from the Shortcut never replaces these values.
- **The browser reads the export.** The file can hold more than 1 GB of text and data that the app does not need. Only one value for each day, the workouts and the routes go to your server.
- Recognising workouts from the heart rate was tested and rejected. It found about 9 of 10, but could not tell strength training from a walk.
- Routes are drawn as a line without a street map, so no map company learns where you live. The line has the colour of your mood that day.
- The import removes route points that change the line by less than 4 metres.

### Patterns

- A pattern appears only with enough days on both sides and a clear difference. The app says that a pattern does not prove a cause.
- “Usual” is the average of the 30 days before.

## Constraints

- **Routes, heart rate and zones of new workouts need a new export.** The Shortcut does not send them.
- **Strava is not a source.** Its [API policy](https://www.strava.com/legal/api_policy) allows apps to keep data for 7 days only, and not to combine it with other data.
- **The Shortcut needs the Actions app and iOS 26.** Without the app, it stops at the workouts, which come last. Everything else has already arrived.
- **Large amounts of data need a permission.** Turn on “Allow Sharing Large Amounts of Data” for Shortcuts. A week of sleep from an Apple Watch is about 250 entries.
- **Shortcuts stops at a type without data.** The types before it have already arrived.
- **A change to the Shortcut needs a Mac,** because Apple signs it there. Run `pnpm shortcut` to write the public file again.
- **The Shortcut has an icon from Apple.** Shortcuts accepts no other icons, so it uses its yellow heart, which is the closest to the logo.
- **Sleep stages are known in English and Portuguese.** Shortcuts sends them in the language of the iPhone. You can add another language in `sleepKind` in `apps/api/src/health.ts`.
- **Days follow one time zone in the history import,** the one of your computer. Workouts use the time zone where they took place.
- **The database is not encrypted.** Someone with access to your server can read it.
- **It is not a medical device.** It gives no advice and no diagnosis.

## License

[MIT](LICENSE)
