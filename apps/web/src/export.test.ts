import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { readExport } from './export'

/** A small zip file. The browser code does not check the checksums, so they stay empty. */
function zip(files: Record<string, string>) {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const [title, data] = [Buffer.from(name), deflateRawSync(text)]
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(title.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(text.length, 24)
    entry.writeUInt16LE(title.length, 28)
    entry.writeUInt32LE(offset, 42)
    parts.push(local, title, data)
    list.push(entry, title)
    offset += 30 + title.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt32LE(Buffer.concat(list).length, 12)
  end.writeUInt32LE(offset, 16)
  return new Blob([Buffer.concat([...parts, ...list, end])])
}

const XML = `<HealthData locale="en">
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Phone" unit="count" startDate="2026-03-02 12:00:00 +0000" endDate="2026-03-02 12:10:00 +0000" value="900"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="kg" startDate="2026-03-02 12:00:00 +0000" endDate="2026-03-02 12:00:00 +0000" value="70"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30.52" durationUnit="min" sourceName="Watch" startDate="2026-03-02 08:00:00 +0000" endDate="2026-03-02 08:31:00 +0000">
  <MetadataEntry key="HKTimeZone" value="Asia/Tokyo"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="5.5" unit="km"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="150.4" minimum="90" maximum="171" unit="count/min"/>
  <WorkoutRoute>
   <FileReference path="/workout-routes/a.gpx"/>
  </WorkoutRoute>
 </Workout>
</HealthData>`
const GPX = '<gpx><trkpt lon="20" lat="10"></trkpt><trkpt lon="20" lat="10.001"></trkpt><trkpt lon="20" lat="10.002"></trkpt></gpx>'

describe('readExport', () => {
  it('reads daily values, workouts and routes, and skips other types', async () => {
    const steps: number[] = []
    const file = zip({ 'apple_health_export/export_cda.xml': 'x'.repeat(5000), 'apple_health_export/exportação.xml': XML, 'apple_health_export/workout-routes/a.gpx': GPX })
    const result = await readExport(file, (done) => steps.push(done))
    expect(result.days).toEqual([{ type: 'steps', days: [['2026-03-02', 900]] }])
    expect(result.workouts).toMatchObject([
      // The time at the place of the workout, and a straight line without its middle point.
      { id: '20260302T080000Z', type: 'Running', date: '2026-03-02', time: '17:00', minutes: 30.5, distanceKm: 5.5, averageHeartRate: 150, maxHeartRate: 171, route: [[10, 20], [10.002, 20]] },
    ])
    expect(steps.at(-1)).toBe(1)
  })
  it('explains a wrong file', async () => {
    await expect(readExport(new Blob(['hello']))).rejects.toThrow('not the zip file')
    await expect(readExport(zip({ 'photo.txt': 'x' }))).rejects.toThrow('does not hold a Health export')
  })
})
