import { ExportError, readExport, type HealthExport } from './export'

export type ImportMessage = { progress: number } | { result: HealthExport } | { error: string }
const post = (message: ImportMessage) => self.postMessage(message)

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    post({ result: await readExport(data, (progress) => post({ progress })) })
  } catch (e) {
    console.error(e)
    post({ error: e instanceof ExportError ? e.message : 'The file could not be read. Create the export again and try once more.' })
  }
}
