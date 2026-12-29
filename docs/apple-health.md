# Send Apple Health data

A web page cannot read Apple Health. An iPhone Shortcut, “Send Health”, reads it and sends it to the API when you run it.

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
- Times are ISO 8601 with an offset.

The Shortcut sends the same data as columns, which is much faster on the iPhone: `@@value`, `@@start`, `@@end`, `@@source` and `@@unit`, each on its own line and followed by one line for each sample.

## Try it on your Wi-Fi

1. Run `pnpm dev`, and in a second terminal `pnpm phone`. The second command creates and signs `apps/api/.phone/Send Health.shortcut`, and accepts Health data from your Wi-Fi for 8 hours. The connection is not encrypted, so use it only on a network that you trust.
2. Send the file to your iPhone with AirDrop and add the Shortcut.
3. In the app, open Settings, then See Apple Health data.
4. Run Send Health on the iPhone. Allow access to Health, to the local network and to the address.
5. If the iPhone says that sharing this many items is not allowed, turn on Settings, Apps, Shortcuts, Advanced, Allow Sharing Large Amounts of Data. A week of Apple Watch sleep is about 250 items.

If the address of the Mac changes, run `pnpm phone` again and send the new file. You can also change the address in the first text of the Shortcut.

## Use a deployed app

This creates the Shortcut for your API and signs it with your Apple Account. It needs a Mac.

```bash
node apps/api/scripts/shortcut.mjs https://api.wellbeing.example.com <HEALTH_TOKEN>
```

The file `Send Health.shortcut` holds the token, so do not share it. Only you and your contacts can open it.

## Good to know

- The Shortcut sends the last 7 days each time (3 days for calories, which have the most samples), so a missed run repairs itself. New values replace the stored ones, except on the oldest day, which can be incomplete.
- The iPhone must be unlocked, because Health is locked with it.
- Shortcuts shows “No Samples Found” and stops when Health has no data of one type in those days. The types before it have already arrived. The order is exercise, sleep, resting heart rate, heart rate variability, steps, calories.
- Shortcuts cannot read workouts or GPS routes. They come from a file, as described below.
- The app knows the English and Portuguese names of the sleep stages. It shows other names as “not counted”. Add them to `sleepKind` in `apps/api/src/health.ts`.

## Import your history

1. In the Health app, tap your picture, then Export All Health Data, and send the file to your Mac.
2. Run `pnpm dev`, and in a second terminal `pnpm import-health <export.zip>`. It reads workouts, GPS routes, sleep, exercise minutes, steps, active calories, resting heart rate and heart rate variability. Run it again with a newer file to add new workouts.

Only one value for each day goes to the API, except for workouts and routes. Days follow the time zone of the Mac, so a night in another time zone can differ by an hour or more around midnight.

For a deployed app, set the address and the token:

```bash
API_URL=https://api.wellbeing.example.com HEALTH_TOKEN=<token> pnpm import-health <export.zip>
```

Routes show where you live and train, so keep the file and the database private. The app draws a route as a line, without a map from another company.
