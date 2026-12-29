// Builds the iPhone Shortcut that sends Apple Health data to the API, and signs it so an iPhone accepts it.
// `pnpm shortcut` writes the public file. It holds no address and no token: the iPhone asks for them when a person adds it.
// `node shortcut.mjs <file> <address> <token>` puts them in the file. Do not share that one.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const NAME = 'Wellbeing Sync.shortcut'
const [file = join(import.meta.dirname, '../../web/public', NAME), address = '', token = ''] = process.argv.slice(2)
const isPublic = !token

const actions = []
/** Adds an action and returns a reference to its result. */
function add(name, output, parameters) {
  const UUID = randomUUID().toUpperCase()
  // The name of an action from another app starts with the name of that app.
  actions.push({ WFWorkflowActionIdentifier: name.startsWith('com.') ? name : `is.workflow.actions.${name}`, WFWorkflowActionParameters: { UUID, ...parameters } })
  return { Type: 'ActionOutput', OutputUUID: UUID, OutputName: output }
}
const input = (value) => ({ Value: value, WFSerializationType: 'WFTextTokenAttachment' })
/** Text with references to results inside it. */
function text(...parts) {
  let string = ''
  const attachmentsByRange = {}
  for (const part of parts) {
    if (typeof part !== 'string') attachmentsByRange[`{${string.length}, 1}`] = part
    string += typeof part === 'string' ? part : '\ufffc'
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: 'WFTextTokenString' }
}
const dictionary = (entries) => ({
  Value: { WFDictionaryFieldValueItems: Object.entries(entries).map(([key, value]) => ({ WFItemType: 0, WFKey: text(key), WFValue: value })) },
  WFSerializationType: 'WFDictionaryFieldValue',
})

function findSamples(type, days, options = {}) {
  return add('filter.health.quantity', 'Health Samples', {
    WFContentItemFilter: {
      Value: {
        WFActionParameterFilterPrefix: 1,
        WFContentPredicateBoundedDate: false,
        WFActionParameterFilterTemplates: [
          { Bounded: true, Operator: 4, Property: 'Type', Removable: false, Values: { Enumeration: { Value: type, WFSerializationType: 'WFStringSubstitutableState' } } },
          // 1001 is "is in the last", 16 is days.
          { Bounded: true, Operator: 1001, Property: 'Start Date', Removable: true, Values: { Number: String(days), Unit: 16 } },
        ],
      },
      WFSerializationType: 'WFContentPredicateTableTemplate',
    },
    WFContentItemSortProperty: 'Start Date',
    WFContentItemSortOrder: 'Latest First',
    ...options,
  })
}

/**
 * All samples as columns: every value, then every start, end and source, one on each line.
 * A loop over the samples does the same, but takes far longer. The format is copied from Shortcuts made on an iPhone.
 */
function columns(name, samples) {
  add('appendvariable', '', { WFVariableName: name, WFInput: input(samples) })
  const all = (...Aggrandizements) => ({ Type: 'Variable', VariableName: name, ...(Aggrandizements.length ? { Aggrandizements } : {}) })
  const property = (PropertyName) => ({ Type: 'WFPropertyVariableAggrandizement', PropertyName })
  const iso = { Type: 'WFDateFormatVariableAggrandizement', WFDateFormatStyle: 'ISO 8601', WFISO8601IncludeTime: true }
  // Without a property, a sample is written as its value.
  return add('gettext', 'Text', {
    WFTextActionText: text('@@value\n', all(), '\n@@start\n', all(property('Start Date'), iso), '\n@@end\n', all(property('End Date'), iso), '\n@@source\n', all(property('Source')), '\n@@unit\n', all(property('Unit'))),
  })
}

/**
 * The newest workouts, one on each line, with tabs between the fields. Shortcuts cannot read workouts, but the free Actions app can.
 * This needs a loop: a column would skip the empty fields, such as the distance of strength training.
 */
function workoutLines(limit) {
  const app = 'com.sindresorhus.Actions'
  const found = add(`${app}.WorkoutAppEntity`, 'Workouts', {
    AppIntentDescriptor: { TeamIdentifier: 'YG56YK5RN5', BundleIdentifier: app, Name: 'Actions', AppIntentIdentifier: 'WorkoutAppEntity', ActionRequiresAppInstallation: true },
    WFContentItemInputParameter: 'Library',
    WFContentItemFilter: {
      Value: { WFActionParameterFilterPrefix: 1, WFActionParameterFilterTemplates: [], WFContentPredicateBoundedDate: false },
      WFSerializationType: 'WFContentPredicateTableTemplate',
    },
    WFContentItemLimitEnabled: true,
    WFContentItemLimitNumber: limit,
  })
  const GroupingIdentifier = randomUUID().toUpperCase()
  add('repeat.each', '', { GroupingIdentifier, WFControlFlowMode: 0, WFInput: input(found) })
  const field = (name, ...more) => ({
    Type: 'Variable',
    VariableName: 'Repeat Item',
    Aggrandizements: [{ Type: 'WFPropertyVariableAggrandizement', PropertyName: name, PropertyUserInfo: { WFLinkEntityContentPropertyUserInfoPropertyIdentifier: name } }, ...more],
  })
  const iso = { Type: 'WFDateFormatVariableAggrandizement', WFDateFormatStyle: 'ISO 8601', WFISO8601IncludeTime: true }
  const fields = [field('startDate', iso), field('endDate', iso), field('workoutType'), field('sourceName'), field('activeCalories'), field('totalDistance')]
  add('gettext', 'Text', { WFTextActionText: text(...fields.flatMap((f, i) => (i ? ['\t', f] : [f]))) })
  const lines = add('repeat.each', 'Repeat Results', { GroupingIdentifier, WFControlFlowMode: 2 })
  return add('text.combine', 'Combined Text', { text: input(lines), WFTextSeparator: 'New Lines' })
}

const comment = (WFCommentActionText) => add('comment', '', { WFCommentActionText })
/** Sends one type and returns what the server says about it. */
function send(field, body) {
  const answer = add('downloadurl', 'Contents of URL', {
    WFURL: text(server, '/api/health-samples'),
    WFHTTPMethod: 'POST',
    ShowHeaders: true,
    WFHTTPHeaders: dictionary({ Authorization: text('Bearer ', secret) }),
    WFHTTPBodyType: 'JSON',
    WFJSONValues: dictionary({ [field]: text(body) }),
  })
  return ['message', 'error'].map((key) => add('getvalueforkey', 'Dictionary Value', { WFDictionaryKey: key, WFInput: input(answer) }))
}

comment('Wellbeing Sync. Needs the free app Actions, by Sindre Sorhus, to read workouts. Sends sleep, exercise, heart values, steps, calories and workouts from Apple Health to your Wellbeing app. The next two texts are the address and the token of your API.')
/** The iPhone asks these questions when a person adds the Shortcut. Each one fills the text of the next action. */
const questions = []
const ask = (Text, DefaultValue) => isPublic && questions.push({ ActionIndex: actions.length, Category: 'Parameter', ParameterKey: 'WFTextActionText', Text, DefaultValue })
ask('What is the address of your Wellbeing API? The Apple Health page of the app shows it.', 'https://')
const server = add('gettext', 'Text', { WFTextActionText: address.replace(/\/$/, ''), CustomOutputName: 'Address' })
server.OutputName = 'Address'
ask('What is your HEALTH_TOKEN? It is one of the variables of the API. Do not use the APP_TOKEN.', '')
const secret = add('gettext', 'Text', { WFTextActionText: token, CustomOutputName: 'Token' })
secret.OutputName = 'Token'

// The menu shows “Exercise Minutes” and “Active Energy”, but the file stores “Exercise Time” and “Active Calories”.
comment('Exercise minutes, one total for each day. Days without exercise count as 0.')
const exercise = send('exercise', columns('Exercise', findSamples('Exercise Time', 7, { WFHKSampleFilteringGroupBy: 'Day', WFHKSampleFilteringFillMissing: true })))
comment('Shortcuts stops at the first type that has no data in these days. The types before it have already arrived then.')
const sleep = send('sleep', columns('Sleep', findSamples('Sleep', 7)))
const restingHeartRate = send('restingHeartRate', columns('Resting Heart Rate', findSamples('Resting Heart Rate', 7)))
const heartRateVariability = send('heartRateVariability', columns('Variability', findSamples('Heart Rate Variability', 7)))
// These two have hundreds of samples a day, so they come after the others and calories go back fewer days.
const steps = send('steps', columns('Steps', findSamples('Steps', 7)))
const activeCalories = send('activeCalories', columns('Active Calories', findSamples('Active Calories', 3)))
// Last, because Shortcuts stops here when the Actions app is missing. Everything else has arrived then.
comment('The 20 newest workouts, through the Actions app. Without this app, the Shortcut stops here, and everything above has already arrived.')
const workouts = send('workouts', workoutLines(20))
const results = [exercise, sleep, restingHeartRate, heartRateVariability, steps, activeCalories, workouts]
add('showresult', '', { Text: text('Wellbeing\n\n', ...results.flatMap((r, i) => (i ? ['\n', ...r] : r))) })

const folder = mkdtempSync(join(tmpdir(), 'shortcut-'))
try {
  const unsigned = join(folder, 'unsigned.shortcut')
  writeFileSync(
    unsigned,
    JSON.stringify({
      WFWorkflowActions: actions,
      WFWorkflowClientVersion: '2700.0.4',
      WFWorkflowMinimumClientVersion: 900,
      WFWorkflowMinimumClientVersionString: '900',
      // Yellow, with a heart like the app's logo. Shortcuts accepts only its own icons.
      WFWorkflowIcon: { WFWorkflowIconStartColor: 4274264319, WFWorkflowIconGlyphNumber: 59481 },
      WFWorkflowImportQuestions: questions,
      WFWorkflowInputContentItemClasses: [],
      WFWorkflowOutputContentItemClasses: [],
      WFWorkflowTypes: [],
      WFWorkflowHasShortcutInputVariables: false,
    }),
  )
  execFileSync('plutil', ['-convert', 'binary1', unsigned])
  // With “anyone”, Apple signs the file and it names no person. The other mode names your Apple Account, and only you and your contacts can open the file.
  execFileSync('shortcuts', ['sign', '--mode', isPublic ? 'anyone' : 'people-who-know-me', '--input', unsigned, '--output', resolve(file)], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 60_000 })
  console.log(`Created ${resolve(file)} with ${actions.length} actions.`)
} finally {
  rmSync(folder, { recursive: true })
}
