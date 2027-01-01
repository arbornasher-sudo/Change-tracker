// Hard guardrails for AI runs: bounded steps, request caps, timeouts and redacted telemetry.
// This module needs no page, so it is checked by the Node tests.
export const MAX_REFINEMENTS = 1
export const DEFAULT_MAX_REQUESTS = 10
export const REQUEST_LIMITS = [1, 3, 5, 10, 20, 50]
export const HIGH_TOKEN_WARN = 6000
export const REQUEST_TIMEOUT_MS = 90000
// The one section a refinement may change together with the lines that changed since the earlier note.
export const intervalKey = 'INTERVAL HISTORY'

// Fast offline approximation (~4 chars/token) used before sending.
export const estimateTokens = text => (text ? Math.ceil(text.length / 4) : 0)

export function planSummary(notes, rulesText = '') {
  const rulesTokens = estimateTokens(rulesText)
  let estNoteTokens = 0
  const oversized = []
  notes.forEach((note, index) => {
    const tokens = estimateTokens(note.outgoing)
    estNoteTokens += tokens
    if (tokens >= HIGH_TOKEN_WARN) oversized.push(index + 1)
  })
  return {
    count: notes.length,
    estNoteTokens,
    estTotalTokens: estNoteTokens + notes.length * rulesTokens,
    oversized,
  }
}

// Local-only hints for common direct identifiers. Never stores or logs matched text.
export function privacyKinds(text) {
  const kinds = []
  if (/[\w.+-]{1,64}@[\w.-]+\.[a-z]{2,}/i.test(text)) kinds.push('email address')
  if (/(?:^|\D)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/.test(text)) kinds.push('phone number')
  if (/(?:^|\D)\d{3}-\d{2}-\d{4}(?:\D|$)/.test(text)) kinds.push('SSN')
  if (/\b(?:mrn|medical record (?:number|no\.?)|fin|csn|account(?:\s+(?:number|no\.?|#))?)\s*[:#-]?\s*\d{4,}/i.test(text)) kinds.push('record number')
  if (/\b(?:dob|date of birth)\s*[:#-]?\s*\d/i.test(text)) kinds.push('birth date')
  if (/https?:\/\/\S+/i.test(text)) kinds.push('web link')
  return kinds
}

// Circuit-breaker classification: stop dispatching unstarted queue items on fatal auth or rate limits.
export function pauseReason(error) {
  if (error?.code === 'auth') return 'auth'
  if (error?.code === 'rate_limit') return 'rate_limit'
  return null
}

// Build a least-privilege, bounded reflection payload covering ONLY flagged/dropped sections.
// Never includes clean sections, excluded sections, repeated/locked sections, headings or comments.
export function buildRefinement({ source, targets, only }) {
  const cleanTargets = targets.filter(target => target && !source.excluded.has(target.key) && !source.repeated.has(target.key))
  const keys = cleanTargets.map(target => target.key)
  if (!keys.length) return null
  const blocks = cleanTargets.map(({ key, before, draft, issues }) => {
    const parts = [
      '[' + key + ']',
      'ORIGINAL:',
      before || '(none)',
      'CURRENT DRAFT:',
      draft || '(omitted in previous reply)',
      'CHECKS TO RESOLVE:',
      ...issues.map(issue => '- ' + issue),
    ]
    return parts.join('\n')
  })
  const needsChanges = (only || keys.includes(intervalKey)) && source.changes
  const text = [
    'Revise only the listed sections to fix the checked discrepancies while keeping the rest concise and accurate.',
    ...blocks,
    ...(needsChanges ? [source.changes] : []),
  ].join('\n\n')
  return { keys, text, estTokens: estimateTokens(text) }
}

const allowedLogKeys = [
  'note', 'phase', 'provider', 'model', 'responseModel', 'task', 'status',
  'httpStatus', 'errorCode', 'durationMs', 'estInputTokens', 'inputTokens',
  'outputTokens', 'sectionCount', 'missingSections', 'flagCount', 'valueIssues',
]

// Strictly redacted structured event log. Only primitive metadata from the allowlist is stored.
export function createRunLog() {
  const events = []
  function record(entry) {
    const clean = { at: new Date().toISOString() }
    for (const key of allowedLogKeys) {
      const value = entry[key]
      if (value === undefined || value === null || value === '') continue
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        clean[key] = value
      }
    }
    events.push(clean)
    return clean
  }
  function totals() {
    let completed = 0, failed = 0, paused = 0, stopped = 0
    let inputTokens = 0, outputTokens = 0, totalDurationMs = 0, refinements = 0
    for (const event of events) {
      if (event.status === 'ok') completed++
      else if (event.status === 'error') failed++
      else if (event.status === 'paused') paused++
      else if (event.status === 'stopped') stopped++
      if (event.phase === 'refine' && event.status === 'ok') refinements++
      if (typeof event.inputTokens === 'number') inputTokens += event.inputTokens
      if (typeof event.outputTokens === 'number') outputTokens += event.outputTokens
      if (typeof event.durationMs === 'number') totalDurationMs += event.durationMs
    }
    return { completed, failed, paused, stopped, refinements, inputTokens, outputTokens, totalDurationMs }
  }
  return {
    events,
    record,
    totals,
    toJSON() {
      return JSON.stringify({ version: 1, redacted: true, summary: totals(), events }, null, 2)
    },
  }
}
