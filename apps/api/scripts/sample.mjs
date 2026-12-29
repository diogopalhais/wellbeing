// Fills the local database with 80 days of invented data, to see the app in use. It never contacts a server.
// `pnpm sample` adds the data. `pnpm sample clear` removes everything from the local database.
import { connect, LOCAL_URL, migrate } from '../src/db.ts'

const url = process.env.DATABASE_URL || LOCAL_URL
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('This replaces all data, so it only works with a database on this computer.')
const db = connect(url)
await migrate(db)

await db.script('DELETE FROM habit_marks; DELETE FROM habits; DELETE FROM days; DELETE FROM workouts; DELETE FROM meta;')
if (process.argv[2] === 'clear') {
  await db.close()
  process.exit()
}

let seed = 42
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const rating = (v) => Math.min(5, Math.max(1, Math.round(v)))
const pad = (n) => String(n).padStart(2, '0')
const notes = [
  'Long walk by the river before work. Clear head all morning.',
  'Too many meetings, no lunch break.',
  'Dinner with friends. Laughed a lot.',
  'Slept badly, kept the day small.',
  'Finished the project that worried me for weeks.',
  'Rain all day. Read on the sofa.',
  'First swim in a month. Tired in a good way.',
]
const habits = ['Read for 20 minutes', 'Walk outside', 'No screens after 22:00']
const values = { days: [], marks: [] }
for (let i = 80; i >= 1; i--) {
  if (random() < 0.08) continue
  const d = new Date()
  d.setDate(d.getDate() - i)
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const wave = Math.sin(i / 6)
  const sleep = Math.round(425 + wave * 35 + (random() - 0.5) * 110)
  const exercise = random() < 0.35 ? 0 : Math.round(10 + random() * 55)
  const walked = random() < 0.6
  const rested = (sleep - 425) / 55
  const mood = rating(3.1 + rested * 0.8 + (walked ? 0.5 : -0.3) + (random() - 0.5) * 1.4)
  const energy = rating(2.8 + rested * 0.6 + (exercise >= 20 ? 0.7 : -0.2) + (random() - 0.5) * 1.4)
  const stress = rating(3 - wave * 1.1 - rested * 0.3 + (random() - 0.5) * 2)
  const note = random() < 0.3 ? notes[Math.floor(random() * notes.length)] : ''
  values.days.push(`('${date}', ${mood}, ${energy}, ${stress}, ${rating(3 + rested + (random() - 0.5))}, ${sleep}, ${exercise}, ${Math.round(3500 + exercise * 90 + (walked ? 2500 : 0))}, ${180 + exercise * 9}, ${Math.round(57 - rested * 3)}, ${Math.round(48 + rested * 8 - stress)}, '${note}')`)
  habits.forEach((_, h) => (h === 1 ? walked : random() < 0.55) && values.marks.push(`('sample-${h}', '${date}')`))
}
const kinds = [
  ['Running', 35, 5.4, 152], ['TraditionalStrengthTraining', 50, null, 112], ['Cycling', 85, 26, 131], ['Walking', 40, 3.4, 98], ['Swimming', 32, 1.1, 126],
]
/** A loop around an invented point in the sea. */
const loop = () => {
  const bends = Array.from({ length: 4 }, (_, k) => [(random() * 0.3) / (k + 1), random() * 6.3])
  return Array.from({ length: 120 }, (_, i) => {
    const a = (i / 119) * 2 * Math.PI
    const r = 0.008 * (1 + bends.reduce((sum, [size, turn], k) => sum + size * Math.sin((k + 2) * a + turn), 0))
    return [Number((30 + r * Math.cos(a)).toFixed(5)), Number((-40 + r * Math.sin(a)).toFixed(5))]
  })
}
const workouts = []
for (let i = 80; i >= 1; i--) {
  for (let n = random() < 0.45 ? (random() < 0.25 ? 2 : 1) : 0; n > 0; n--) {
    const [type, length, km, heart] = kinds[Math.floor(random() ** 1.6 * kinds.length)]
    const d = new Date()
    d.setDate(d.getDate() - i)
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const size = 0.7 + random() * 0.7
    const minutes = Math.round(length * size)
    const data = {
      id: `${date.replaceAll('-', '')}T${pad(6 + n * 5)}1500Z`, type, date, time: `${pad(6 + n * 5)}:15`, minutes, distanceKm: km && Number((km * size).toFixed(2)), calories: minutes * 8,
      averageHeartRate: heart, maxHeartRate: heart + 24, climbM: type === 'Cycling' ? 180 : null, indoor: !km, zones: [0.3, 0.3, 0.2, 0.15, 0.05].map((z) => Math.round(z * minutes)),
    }
    workouts.push(`('${data.id}', '${JSON.stringify(data)}', ${km && type !== 'Swimming' ? `'${JSON.stringify(loop())}'` : 'NULL'})`)
  }
}
await db.script(
  `INSERT INTO habits (id, name, created_at) VALUES ${habits.map((name, h) => `('sample-${h}', '${name}', '2026-01-0${h + 1}')`).join(', ')};
   INSERT INTO days (date, mood, energy, stress, sleep_quality, sleep_minutes, exercise_minutes, steps, active_calories, resting_heart_rate, heart_rate_variability, note) VALUES ${values.days.join(', ')};
   INSERT INTO habit_marks (habit_id, date) VALUES ${values.marks.join(', ')};
   INSERT INTO workouts (id, data, route) VALUES ${workouts.join(', ')};
   INSERT INTO meta (key, value) VALUES ('last_health_sync', '${new Date().toISOString()}');`,
)
console.log(`Added ${values.days.length} sample days and ${workouts.length} workouts to the local database.`)
await db.close()
