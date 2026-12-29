# Send Apple Health data

A web page cannot read Apple Health, so the data arrives in two ways:

- **Your history:** the web app imports the file that the Health app creates.
- **New data:** an iPhone Shortcut, “Wellbeing Sync”, sends sleep, workouts, exercise, steps, calories and heart values.

## Import your history

1. In the Health app on the iPhone, tap your picture, then Export All Health Data. Save the file, or send it to your computer.
2. In the web app, open Settings, Apple Health and import, then Choose the export file.

The browser reads the file. Only one value for each day, the workouts and the routes go to your server. Days follow the time zone of the device that imports, so a night in another time zone can differ by an hour or more around midnight.

You can import again at any time: it adds no copies. A newer file also adds the routes, heart rate, zones and climb of workouts that came from the Shortcut.

Routes show where you live and train, so keep the file and the database private. The app draws a route as a line, without a map from another company.

## Install the Shortcut

1. Install the free app [Actions](https://apps.apple.com/app/id1586435171) on the iPhone. It needs iOS 26 or later. Shortcuts cannot read workouts without it. After you install it, open it once and restart the iPhone. An iOS bug hides its actions until then.
2. On the iPhone, open the Apple Health page of your app and tap Get Wellbeing Sync. You can also use [the file in this repository](../apps/web/public/Wellbeing%20Sync.shortcut). Open the file and tap Add Shortcut.
3. Answer the two questions: the address of your API, without a slash at the end, and your `HEALTH_TOKEN`. The app shows the address.
4. Turn on Settings, Apps, Shortcuts, Advanced, Allow Sharing Large Amounts of Data. A week of Apple Watch sleep is about 250 items.
5. Run it once, and allow access to Health, to Actions and to the address.

Your copy then holds your token, so do not share it from the Shortcuts app. Share the public file instead. To change an answer later, edit the first two texts of the Shortcut.

### Run it automatically

The iPhone must be unlocked, because Health is locked with it. So choose a moment when you use the iPhone, not a fixed time:

1. In Shortcuts, open Automation, tap +, then App.
2. Choose an app that you open once or twice a day, such as Fitness, then Is Opened and Run Immediately.
3. Choose Wellbeing Sync.

Each run sends the last days again, so a missed run repairs itself.

## What the API expects

`POST /api/health-samples` with the header `Authorization: Bearer <HEALTH_TOKEN>` and one or more of the text fields below, together or in separate requests. Each line is one sample. The source and the unit are optional.

```json
{
  "sleep": "Core|2026-12-27T23:10:00+00:00|2026-12-28T02:40:00+00:00\nREM|2026-12-28T02:40:00+00:00|2026-12-28T03:05:00+00:00",
  "exercise": "32|2026-12-27T00:00:00+00:00"
}
```

- `sleep`: `value|start|end|source`. The API leaves out “In Bed” and “Awake”, and counts overlapping samples once.
- `exercise`: `minutes|start|end|source`. The API adds up the samples of each day.
- `steps` and `activeCalories`: `value|start|end|source|unit`. The API adds up each day. Where samples overlap, only the highest counts, because an iPhone and a Watch record the same walk.
- `restingHeartRate` and `heartRateVariability`: `value|start`. The API stores the average of each day.
- `workouts`: `start`, `end`, `type`, `source`, `calories` and `distance`, with tabs between them.
- Times are ISO 8601 with an offset.

The Shortcut sends the same data as columns, which is much faster on the iPhone: `@@value`, `@@start`, `@@end`, `@@source` and `@@unit`, each on its own line and followed by one line for each sample.

## Try it on your Wi-Fi

1. Run `pnpm dev`, and in a second terminal `pnpm phone`. The second command creates and signs `apps/api/.phone/Wellbeing Sync.shortcut`, and accepts Health data from your Wi-Fi for 8 hours. The connection is not encrypted, so use it only on a network that you trust.
2. Send the file to your iPhone with AirDrop and add the Shortcut.
3. In the app, open Settings, then Apple Health and import.
4. Run Wellbeing Sync on the iPhone. Allow access to Health, to the local network and to the address.
5. If the iPhone says that sharing this many items is not allowed, turn on Settings, Apps, Shortcuts, Advanced, Allow Sharing Large Amounts of Data. A week of Apple Watch sleep is about 250 items.

If the address of the Mac changes, run `pnpm phone` again and send the new file. You can also change the address in the first text of the Shortcut.

## Good to know

- The Shortcut sends the last 7 days each time (3 days for calories, which have the most samples), so a missed run repairs itself. New values replace the stored ones, except on the oldest day, which can be incomplete.
- Shortcuts shows “No Samples Found” and stops when Health has no data of one type in those days. The types before it have already arrived. The order is exercise, sleep, resting heart rate, heart rate variability, steps, calories, workouts. Without the Actions app, it stops at the workouts.
- The Shortcut sends the 20 newest workouts. It counts the time from start to end, with the pauses. The export has the time without them, and it wins.
- The app knows the English and Portuguese names of the sleep stages. It shows other names as “not counted”. Add them to `sleepKind` in `apps/api/src/health.ts`.

## Change the Shortcut

`apps/api/scripts/shortcut.mjs` builds it. On a Mac, run `pnpm shortcut` to write `apps/web/public/Wellbeing Sync.shortcut` again. Apple signs the file, and the signature names no person.
