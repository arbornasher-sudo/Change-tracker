import { readImages } from './patient-images.js'
import { sections } from './samples.js'
import { readSkills } from './skills.js'
// Versions mostly repeat each other. Older ones are kept as lists of indexes into
// doc.pool, a set of unique HTML blocks. The current version always keeps its full HTML.
const blockStart = /(?=<(?:h[1-3]|p|ul|ol|table|blockquote|pre)[ >])/
const lookups = new WeakMap()

export function packHistory(doc) {
  doc.pool ??= []
  let lookup = lookups.get(doc.pool)
  if (!lookup) lookups.set(doc.pool,lookup = new Map(doc.pool.map((block,i) => [block,i])))
  for (const version of doc.versions.slice(1)) {
    if (version.html === undefined) continue
    version.parts = version.html.split(blockStart).map(block => {
      if (!lookup.has(block)) lookup.set(block,doc.pool.push(block)-1)
      return lookup.get(block)
    })
    delete version.html
  }
}
export const htmlOf = (doc,version) => version.html ?? version.parts.map(i => doc.pool[i]).join('')

const check = ok => { if (!ok) throw new Error('Not a Folio document') }
const isText = value => typeof value === 'string'
const isTime = value => Number.isFinite(value) && Math.abs(value) <= 8.64e15

// A backup file is untrusted input. Copy known fields only. An entry that is malformed, or comes from
// a later version of Folio, is skipped and counted, so it cannot keep the readable notes from coming back.
export function readBackup(text) {
  const data = JSON.parse(text)
  check(data?.folio === 1 && Array.isArray(data.docs))
  const unreadable = {docs:0,library:0}
  const readable = (entries,read,kind) => entries.flatMap(entry => {
    try { return [read(entry)] } catch { unreadable[kind]++; return [] }
  })
  const docs = readable(data.docs,readDoc,'docs')
  check(docs.length || !data.docs.length)
  const listed = data.library ?? []
  const library = readable(Array.isArray(listed) ? listed : [null],entry => readLibrary([entry])[0],'library')
  return {docs,library,skills:readSkills(data.skills),images:readImages(data.images),unreadable}
}
function readLayout(layout) {
  check(Array.isArray(layout) && layout.length && layout.every(i=>Number.isInteger(i) && i>=0 && i<sections.length))
  return [...new Set(layout)]
}
export function readLibrary(entries=[]) {
  check(Array.isArray(entries))
  return entries.map(entry=>{
    check(entry && isText(entry.name) && entry.name.trim() && entry.name.length<=80)
    const {name,kind} = entry
    if (kind==='rounds') return {name,kind,layout:readLayout(entry.layout)}
    check(['writing','snippet'].includes(kind) && isText(entry.text) && entry.text.trim() && entry.text.length<=8000)
    return {name,kind,text:entry.text}
  })
}
export function readDoc(doc) {
  check(doc && isText(doc.id) && isTime(doc.created) && Array.isArray(doc.versions) && doc.versions.length)
  const pool = doc.pool ?? []
  check(Array.isArray(pool) && pool.every(isText))
  const versions = doc.versions.map((v,i) => {
    check(v && isText(v.title) && isTime(v.at))
    const copy = {title:v.title,at:v.at}
    if (isText(v.html)) copy.html = v.html
    else {
      check(v.html==null && Array.isArray(v.parts) && v.parts.every(n => Number.isInteger(n) && n>=0 && n<pool.length))
      if (i) copy.parts = v.parts
      else copy.html = htmlOf({pool},{parts:v.parts})
    }
    for (const key of ['location','label']) if (isText(v[key])) copy[key] = v[key]
    return copy
  })
  const copy = {id:doc.id,folder:doc.folder==='NICU'?'NICU':'Personal',created:doc.created,
    rounds:!!doc.rounds,versions,pool,roomsScanned:!!doc.roomsScanned,trashed:!!doc.trashed}
  if (doc.pinned===true) copy.pinned = true
  if (doc.layout!==undefined) copy.layout = readLayout(doc.layout)
  const style = doc.timed
  if (style && isTime(style.since) && /^#[0-9a-f]{6}$/i.test(style.color)) {
    copy.timed = {since:style.since,color:style.color,bold:!!style.bold,italic:!!style.italic}
  }
  return copy
}

// Add what is missing. Skip a note whose backed-up state is already in local history.
// If the two have diverged, the backup arrives as a separate copy.
export function mergeDocs(docs,incoming) {
  const added = []
  for (const doc of incoming) {
    const [last] = doc.versions
    const same = [...docs,...added].filter(d => d.id === doc.id || d.source === doc.id)
    if (same.some(d => d.versions.some(v => v.at === last.at && v.title === last.title &&
      htmlOf(d,v) === last.html))) continue
    added.push(same.length ? {...doc,id:crypto.randomUUID(),source:doc.id} : doc)
  }
  return added
}
