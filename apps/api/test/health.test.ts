import { describe, expect, it } from 'vitest'
import { describeSamples, HealthFormatError, parseAverages, parseExercise, parseSleep, parseTotals, parseWorkouts, workoutType } from '../src/health'

describe('parseSleep', () => {
  it('counts overlapping samples from two devices once, on the day of waking', () => {
    const { minutes } = parseSleep(
      ['Core|2026-12-27T23:00:00+00:00|2026-12-28T03:00:00+00:00', 'Asleep|2026-12-27T23:30:00+00:00|2026-12-28T06:00:00+00:00'].join('\n'),
    )
    expect(Object.fromEntries(minutes)).toEqual({ '2026-12-28': 420 })
  })

  it('leaves out time in bed and awake', () => {
    const { minutes, ignored } = parseSleep(
      'In Bed|2026-12-27T22:00:00Z|2026-12-28T07:00:00Z\nAwake|2026-12-28T02:00:00Z|2026-12-28T02:10:00Z\nREM|2026-12-28T03:00:00Z|2026-12-28T04:00:00Z',
    )
    expect([...minutes]).toEqual([['2026-12-28', 60]])
    expect(ignored).toEqual([])
  })

  it('keeps a stage that ends before midnight with the next morning', () => {
    const { minutes } = parseSleep('Deep|2026-12-27T22:30:00+0100|2026-12-27T23:30:00+0100')
    expect([...minutes]).toEqual([['2026-12-28', 60]])
  })

  it('uses the date on the phone, not the UTC date', () => {
    const { minutes } = parseSleep('Core|2026-12-28T00:30:00+13:00|2026-12-28T07:30:00+13:00')
    expect([...minutes]).toEqual([['2026-12-28', 420]])
  })

  it('reads columns, with or without a source', () => {
    const start = ['2026-12-28T00:00:00+00:00', '2026-12-28T03:00:00+00:00'].join('\n')
    const end = ['2026-12-28T03:00:00+00:00', '2026-12-28T04:30:00+00:00'].join('\n')
    const columns = `@@value\nCore\nREM\n@@start\n${start}\n@@end\n${end}\n@@source\n`
    expect(parseSleep(columns).minutes.get('2026-12-28')).toBe(270)
    expect(describeSamples('sleep', `${columns}Watch\nWatch`).samples[1]).toMatchObject({ value: 'REM', source: 'Watch', counted: true })
    expect(parseSleep('@@value\n\n@@start\n\n@@end\n\n@@source\n').minutes.size).toBe(0)
  })
  it('explains columns that do not match', () => {
    expect(describeSamples('sleep', '@@value\nCore\nREM\n@@start\n2026-12-28T00:00:00Z\n@@end\n').error).toMatch(/2 values, 1 starts and 0 ends/)
  })
  it('reads Portuguese sleep names', () => {
    const { minutes, ignored } = parseSleep(
      ['Essencial|2026-12-28T00:00:00Z|2026-12-28T01:00:00Z', 'Acordado|2026-12-28T01:00:00Z|2026-12-28T02:00:00Z', 'Profundo|2026-12-28T02:00:00Z|2026-12-28T03:00:00Z', 'Sem Dormir|2026-12-28T03:00:00Z|2026-12-28T04:00:00Z', 'A dormir|2026-12-28T04:00:00Z|2026-12-28T05:00:00Z'].join('\n'),
    )
    expect([minutes.get('2026-12-28'), ignored]).toEqual([180, []])
  })
  it('reports values it does not know', () => {
    expect(parseSleep('Tiefschlaf|2026-12-28T00:00:00Z|2026-12-28T01:00:00Z').ignored).toEqual(['Tiefschlaf'])
  })

  it('rejects times without an offset', () => {
    expect(() => parseSleep('Core|28 Dec 2026 at 01:00|28 Dec 2026 at 02:00')).toThrow(HealthFormatError)
  })
})

describe('parseExercise', () => {
  it('adds up samples per day and accepts units and decimal commas', () => {
    const text = '12 min|2026-12-27T08:00:00Z\n1,5|2026-12-27T09:00:00Z\n30|2026-12-28T00:00:00Z|2026-12-29T00:00:00Z'
    expect(Object.fromEntries(parseExercise(text))).toEqual({ '2026-12-27': 14, '2026-12-28': 30 })
  })

  it('accepts empty text', () => {
    expect(parseExercise('').size).toBe(0)
  })
})

describe('parseTotals', () => {
  const span = (value: string, from: string, to: string, unit = '') => `${value}|2026-12-28T${from}:00Z|2026-12-28T${to}:00Z||${unit}`
  it('counts a walk that two devices recorded once, and adds the rest', () => {
    const phone = span('1000', '10:00', '10:10')
    const watch = [span('600', '10:00', '10:05'), span('500', '10:05', '10:10'), span('200', '12:00', '12:05')]
    expect(parseTotals([phone, ...watch].join('\n'), true).get('2026-12-28')).toBe(1300)
  })
  it('divides a sample at midnight', () => {
    expect(Object.fromEntries(parseTotals('100|2026-12-27T23:50:00Z|2026-12-28T00:10:00Z'))).toEqual({ '2026-12-27': 50, '2026-12-28': 50 })
  })
  it('reads thousands, decimals, kilojoules and samples without a length', () => {
    expect(parseTotals(span('1.234', '10:00', '10:10'), true).get('2026-12-28')).toBe(1234)
    expect(parseTotals([span('0,6', '10:00', '10:01'), span('0,6', '10:01', '10:02')].join('\n')).get('2026-12-28')).toBe(1)
    expect(parseTotals(span('418.4', '10:00', '10:10', 'kJ')).get('2026-12-28')).toBe(100)
    expect(parseTotals(span('7', '10:00', '10:00')).get('2026-12-28')).toBe(7)
  })
})

it('turns heart rate variability in seconds into milliseconds', () => {
  expect(describeSamples('heartRateVariability', '0.0681234567891234|2026-12-28T01:00:00Z\n0.05|2026-12-28T05:00:00Z\n').days).toEqual({ '2026-12-28': 59 })
  expect(describeSamples('heartRateVariability', '48|2026-12-28T01:00:00Z').days).toEqual({ '2026-12-28': 48 })
})

it('averages heart values per day', () => {
  expect(Object.fromEntries(parseAverages('40|2026-12-28T01:00:00Z\n51|2026-12-28T05:00:00Z\n60|2026-12-27T05:00:00Z'))).toEqual({ '2026-12-28': 46, '2026-12-27': 60 })
})

describe('workouts from the Shortcut', () => {
  it('gives each name the type that the Health export uses', () => {
    const names = ['Running', 'Outdoor Run', 'traditionalStrengthTraining', 'Functional Strength Training', 'Musculação', 'Ciclismo', 'Table Tennis', 'HKWorkoutActivityTypeYoga', '🏋️']
    expect(names.map(workoutType)).toEqual(['Running', 'Running', 'TraditionalStrengthTraining', 'FunctionalStrengthTraining', 'TraditionalStrengthTraining', 'Cycling', 'TableTennis', 'Yoga', 'Other'])
  })
  it('reads distances with and without a unit', () => {
    const km = (distance: string) => parseWorkouts(`2026-03-02T08:00:00Z\t2026-03-02T08:30:00Z\tRunning\tWatch\t\t${distance}`)[0].distanceKm
    expect(['5.2 km', '5,2 km', '5200 m', '5200.4', '5.2', '2 mi', '0', ''].map(km)).toEqual([5.2, 5.2, 5.2, 5.2, 5.2, 3.22, null, null])
  })
})
