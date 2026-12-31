import { createNodeFromContent } from '@tiptap/core'
import { DOMParser, Fragment } from '@tiptap/pm/model'
import { patientBody, sections } from './samples.js'
import { withoutAnnotations } from './annotations.js'
import { listItem, tidyBlocks } from './tidy.js'

const aliases = [
  ['interval hx','interval events','overnight events','overnight updates','24h events'],
  ['neurologic','neurological','neurology'],
  ['cv','cardio','cardiac','cardiovascular','cardiovascular/vascular'],
  ['respiratory','pulm','pulmonary'], ['renal','gu','renal/electrolytes'],
  ['gastrointestinal','gi/nutrition'], ['endocrine'], ['hematology','heme/onc'],
  ['id','infectious disease','infectious diseases','id/infection'],
  ['l/d/a','lda','lines','lines/drains','lines/drains/airways'],
]
const labels = new Map([['dispo','dispo'],['disposition','dispo'],['review flags','flags']])
sections.forEach((name,i) => {
  for (const label of [name.toLowerCase(),...aliases[i]]) labels.set(label,String(i))
})

// A label must stand alone or have a separator. Ordinary sentences stay in their section.
export function section(text) {
  const match = /^(?:#{1,3}\s*)?([a-z0-9 /&]{2,36}?)(?:\s*[:|–—\t]\s*|\s+-\s+|$)/i.exec(text)
  if (!match) return
  const key = match[1].trim().toLowerCase().replace(/\s*[/&]\s*/g,'/').replace(/ +/g,' ')
  const band = labels.get(key)
  if (band) {
    // Keep a typed dash, even after the section name. It can carry meaning.
    const dash = match[0].search(/[–—-]/)
    return {band,skip:dash<0 ? match[0].length : dash}
  }
}

// Names used in pasted lists only. Saved headings and exports keep to the list above.
const pasted = new Map(Object.entries({
  0:['overnight'],
  1:['neuro exam','neurologic exam','neuro/psych','neuro/sedation'],
  2:['cvs','cardiac/vascular'],
  3:['pulmonary/vent','pulm/vent','resp/vent','respiratory/vent','pulm/airway','resp/airway'],
  4:['renal/lytes','gu/renal','renal/fen'],
  5:['fen/gi','gi/fen','gi/nutr'],
  6:['endo/metabolic'],
  7:['hem','hem/onc','heme/coag','hematology/oncology'],
  8:['infectious','id/abx','infectious disease/id'],
  9:['lines/tubes','lines/tubes/drains','lines/tubes/airway'],
}).flatMap(([band,names]) => names.map(name => [name,band])))
// `body` is the note so far. A label inside its own section is a line of that section,
// and "Overnight" names Interval history only before the systems start.
function pastedSection(text, body=[]) {
  const known = section(text)
  if (known) return known
  const match = /^(?:#{1,3}\s*)?([a-z0-9 /&]{2,36}?)(?:\s*[:|–—\t]\s*|\s*-\s+|$)/i.exec(text)
  if (!match) return
  const key = match[1].trim().toLowerCase().replace(/\s*[/&]\s*/g,'/').replace(/ +/g,' ')
  const band = labels.get(key) ?? pasted.get(key), last = body.findLast(line => line.label)
  if (!band || (pasted.has(key) && last && (last.label.band===band || key==='overnight'))) return
  return {band, skip:match[0].length}
}
const cutLine = ({text,content,...line},from,to=text.length) => {
  const part = text.slice(from,to), start = from+part.length-part.trimStart().length
  const end = start+part.trim().length
  return {...line,text:text.slice(start,end),content:content?.cut(start,end)}
}
// "1234 Example. Neuro: … CV: …" is several lines written as one. A single label
// in the middle of a sentence is not enough to divide it.
export function splitLabels(line) {
  const starts = []
  // Tabs separate table cells, and a cell can hold a label of its own.
  if (line.text.includes('\t')) return [line]
  for (const found of line.text.matchAll(/(^|[.;|,]\s+)([a-z][a-z0-9 /&]{1,35}?)\s*:\s/gi)) {
    if (labels.has(found[2].toLowerCase()) || (pasted.has(found[2].toLowerCase()) && !/^overnight$/i.test(found[2])))
      starts.push({at:found.index+found[1].length,comma:found[1].startsWith(',')})
  }
  if (!starts.length) return [line]
  const [first] = starts, head = line.text.slice(0,first.at).replace(/[\s.;|,]+$/,'')
  const patient = head && (patientRow(head,false) || likelyPatient(head,'Neuro:'))
  if (first.at && !patient) return [line]
  // Commas separate items in a sentence, so they count only right after a patient.
  const cuts = starts.filter((start,i) => !start.comma || (!i && patient)).map(start => start.at)
  if (!first.at && cuts.length<2) return [line]
  return [...new Set([0,...cuts])].map((at,i,all) => ({...cutLine(line,at,all[i+1]),...patient && !i ? {head} : {}}))
}

function linesFromClipboard(schema, data, slice, plain) {
  const text = data?.getData('text/plain') || ''
  const html = !plain && data?.getData('text/html')
  const lines = [], lists = new Map()
  function add(raw, content, list) {
    const clean = raw.replace(/\u00a0/g,' ').trim()
    if (!clean) return
    const offset = raw.length-raw.trimStart().length
    lines.push({text:clean,content:content?.cut(offset,offset+clean.length),list})
  }
  // Markdown marks bold with pairs of asterisks. Three of them are a placeholder.
  function addPlain(raw) {
    const parts = raw.trim().split(/(?<!\*)\*\*(?!\*)(\S(?:[^*\n]*?\S)?)\*\*(?!\*)/)
    if (parts.length<2) return add(raw)
    // A bullet before a bold name, as in "- **Resp:** RA", is part of the list style.
    if (/^[-*•]\s+$/.test(parts[0]) && section(parts[1].trim())) parts[0] = ''
    const text = parts.join('')
    add(text,Fragment.fromArray(parts.flatMap((part,i) => part ? [schema.text(part,i%2 ? [schema.marks.bold.create()] : [])] : [])))
  }
  if (html) {
    // The editor supplies a schema-parsed slice. Use the same parser in the patient dialog.
    if (!slice) {
      const template = document.createElement('template')
      template.innerHTML = html
      slice = withoutAnnotations(DOMParser.fromSchema(schema).parseSlice(template.content))
    }
    slice.content.descendants((node,pos,parent) => {
      if (['bulletList','orderedList','taskList'].includes(node.type.name)) {
        node.forEach((item,at,i) => lists.set(item,{type:node.type.name,checked:!!item.attrs.checked,start:(node.attrs.start ?? 1)+i}))
      }
      if (node.type.name === 'tableRow' && node.childCount > 1) {
        const cells = []
        node.forEach(cell => cells.push(cell.textBetween(0,cell.content.size,' ',' ').trim()))
        add(cells.join('\t'))
        return false
      }
      if (!node.isTextblock) return
      let start = 0
      const raw = node.textBetween(0,node.content.size,'','\n')
      for (const line of raw.split('\n')) {
        // Only the first line of an item carries its bullet or number.
        add(line,node.content.cut(start,start+line.length),node===parent?.firstChild && !start ? lists.get(parent) : undefined)
        start += line.length+1
      }
      return false
    })
    if (!lines.length && !text) {
      const raw = slice.content.textBetween(0,slice.content.size,'\n','\n')
      for (const line of raw.split('\n')) add(line)
    }
    if (lines.length > 1 || (lines.length && !text.includes('\n'))) return lines
    lines.length = 0
  }
  for (const line of text.split(/[\r\n\f\u2028\u2029]+/)) addPlain(line)
  return lines
}

const columnHeader = /^(?:bed|room|rm)\s*(?:#|number)?[\s|,:-]+(?:patient|name|primary issue|diagnosis|issue)\b/i
const code = /^(?:[a-z]{1,5}-?)?\d{1,5}(?:-[a-z\d]{1,5})?[a-z]?$/i
const pageInfo = /^(?:page\s+\d+\s+(?:of|\/)\s*\d+|(?:nicu|neuro icu) rounds?\s+\d{1,2}\/\d{1,2}.*\|.*)$/i
const cells = line => line.replace(/^\||\|$/g,'').split(/[\t|]/).map(s => s.trim())

const roomOrder = new Intl.Collator('en',{numeric:true,sensitivity:'base'})
const sortKey = bed => bed.replace(/^(H22|G20)[./-]?(?=\d)/i,'$1-')
export const byRoom = (a,b) => roomOrder.compare(sortKey(a.bed),sortKey(b.bed))

const years = String.raw`\d{1,3}[ -]*(?:years?|yrs?|y\.?o\.?|y\/o)(?![a-z])`
const aged = String.raw`(?:${years}|\d{1,3}[ -]?[MF](?![\p{L}\d]))`
const roomCode = String.raw`(?:\d{4}|(?:H22|G20)(?:(?:\s*[./–—-])?\s*\d+[a-z]?|[./-]?[a-z]\d*)?(?:[-.]\d+)?)`
// A single space is enough between these room codes and a surname or an age.
const roomName = new RegExp(String.raw`^(${roomCode})(?:\s*[.):|,–—-]\s*|\s+)(\p{L}.*|${aged}.*)$`,'iu')
const unit = /^(?:ml|mcg|mg|kg|cc|mEq|mmHg|units?|kcal|hrs?|hours?|am|pm|days?|weeks?|doses?|bags?|tabs?)\b/i
const isYears = new RegExp('^'+years,'i'), isAge = new RegExp('^'+aged,'iu'), hasAge = new RegExp(String.raw`(?<![\p{L}\d])`+aged,'iu')

function patientRow(text, inRoster, next='') {
  const hashed = /^#{1,3}\s+/.test(text)
  const line = text.replace(/^(?:[•*|–-]|#{1,3}|\d{1,3}[.)])\s+/,'').replace(/[‐‑‒]/g,'-')
  const prefix = /^(?:bed|room|rm)\b[ .:#\t-]*/i.exec(line)
  const rest = line.slice(prefix?.[0].length || 0)
  if (!prefix && (/^\d{1,2}:\d{2}\b/.test(rest) || isYears.test(rest))) return
  const inline = roomName.exec(rest)
  // "1400 5 m walk" is a time and a distance. An age after a room has a capital letter.
  if (inline && !prefix && /^\d/.test(inline[2]) && !isYears.test(inline[2]) && !/^\d{1,3}[ -]?[MF](?![\p{L}\d/])/u.test(inline[2])) return
  const named = inline || (next && !pastedSection(next) && !pageInfo.test(next) &&
    roomName.exec(rest+' '+next))
  if (named && !unit.test(named[2])) {
    if (!inline && patientRow(next,false)) return
    const bed = named[1].replace(/[\s/–—-]+/,'-').toUpperCase()
    return {bed,issue:inline ? named[2].replace(/\s*\|$/,'').trim() : '',roomAt:text.length-rest.length,
      named:true,explicit:!!prefix,coded:true,body:[]}
  }
  // "# 2 - Fever" is a problem, not a room.
  if ((named || hashed) && !prefix) return
  const match = /^([^\s|,:–—]+)(\s*[:|,–—]\s*|\s+-\s+|\s+|$)(.*)$/.exec(rest)
  if (!match || !code.test(match[1])) return
  const [,bed,sep,value] = match
  const issue = value.replace(/\s*\|$/,'').trim()
  const coded = /^[a-z]+(?:-\d+|\d+-\d+)$/i.test(bed)
  const columns = /[\t|:–—]|\s-\s| {2,}/.test(sep)
  if (!prefix && !inRoster && !coded && !columns) return
  return {bed,issue,explicit:!!prefix,coded,body:[]}
}

// Text that may start a patient but could also belong to the note above. Always asked about.
const person = String.raw`\p{Lu}[\p{L}'’.-]*(?:,?\s+\p{Lu}[\p{L}'’.-]*){0,2}`
const unitRoom = String.raw`(?:neuro[ -]?)?(?:nicu|nsicu|micu|sicu|cvicu|ccu|icu|imcu?|pcu|unit|step-?down)\s*-?\s*\d{1,4}[a-z]?`
const looks = {
  unit:new RegExp(String.raw`^(${unitRoom})(?:\s*[.):|,–—-]\s*|\s+)(.+)$`,'iu'),
  after:new RegExp(String.raw`^(${person}),?\s*(?:([(\[])\s*)?(?:(?:[Bb][Ee][Dd]|[Rr][Oo]{0,2}[Mm])\s*)?(\d{4}|(?:[Hh]22|[Gg]20)[-./ ]?\w*(?:[-.]\d+)?)(?:\s*[)\]])?(?:[\s,:–-]+(.*))?$`,'u'),
  within:new RegExp(String.raw`^(${years}.*?)\s+(?:in|at)\s+(?:(?:bed|room|rm)\s+(\d{1,4}[a-z]?)|((?:bed\s+|room\s+|rm\s+)?(?:H22|G20)[-./ ]?\w*(?:[-.]\d+)?))(?![\p{L}\d])(.*)$`,'iu'),
  short:new RegExp(String.raw`^(\d{1,3}[a-z]?)\s+(${person}(?:[\s,].*)?)$`,'u'),
  person:new RegExp(String.raw`^${person},?\s+${aged}(?:[\s,].*)?$`,'u'),
}
const bedCode = text => text.trim().replace(/^(?:bed|room|rm)\s+/i,'').replace(/[\s/–—-]+/g,'-').toUpperCase()
// `body` is the current patient's note, or undefined before the first one. `before` is the kind just accepted.
function likelyPatient(text, next='', body, before) {
  const line = text.replace(/^(?:[•*–-]|#{1,3}|\d{1,3}[.)])\s+/,'').replace(/[‐‑‒]/g,'-')
  const starts = value => new RegExp('^'+person,'u').test(value) || isAge.test(value)
  const support = hasAge.test(line) || !!(next && pastedSection(next))
  const guess = (kind,bed,issue,reason) => ({bed:bedCode(bed),issue:issue.trim(),kind,reason,explicit:false,coded:true,body:[]})
  let found
  if ((found = looks.unit.exec(line)) && starts(found[2]) && !unit.test(found[2])) return guess('unit',found[1],found[2],'Starts with a unit and a number')
  if ((found = looks.after.exec(line))) {
    const [,name,open,code,rest=''] = found, plain = /^\d{4}$/.test(code)
    const again = before==='after' || !!looks.after.exec(next)
    // "CK 5200" and "Keppra 1500 mg" are results and doses. "Echo (2024)" is a year.
    const value = plain && (unit.test(rest) || /^[A-Z]{1,4}$/.test(name) ||
      (body && (open ? /^(?:19|20)/.test(code) && !hasAge.test(line) : before!=='after')))
    if (!value && (support || again)) return guess('after',code,name+' '+rest,'The room comes after the name')
  }
  if (!body && (found = looks.within.exec(line))) return guess('within',found[2] ?? found[3],found[1]+found[4],'The room is inside a sentence')
  if (support && (found = looks.short.exec(line)) && !unit.test(found[2])) return guess('short',found[1],found[2],'A short number that could be a bed')
  if (looks.person.test(line) && (!body || (body.some(line => line.label) && next && pastedSection(next)))) return guess('person','',line,'No room found')
}

export function headingRoom(node) {
  if (node.type.name !== 'heading' || node.attrs.level !== 1) return
  const text = node.textContent.trim()
  const row = patientRow(text,false)
  if (row) return row
  const match = /^bed\s+(\S+)\s*(.*)$/i.exec(text)
  if (match || node.attrs.band==='patient') return {bed:match?.[1] || '—',issue:match ? match[2] : text}
}

// Keep the original text nodes and their time marks when upgrading a saved note.
export function recognizeSavedRooms(doc) {
  const schema = doc.type.schema
  const blocks = [], lines = []
  const plain = node => !node.attrs.band && ['paragraph','heading'].includes(node.type.name)
  function collect(node) {
    if (node.type.name==='table' && node.children.every(row =>
      row.children.every(cell => cell.childCount===1 && plain(cell.firstChild)))) {
      const rows = node.children.map(row => schema.node('paragraph',null,
        row.children.flatMap((cell,i) => [...(i ? [schema.text(' ')] : []),...cell.firstChild.children])))
      if (rows.every(row => columnHeader.test(row.textContent) || patientRow(row.textContent.trim(),false)?.named)) {
        rows.forEach(collect)
        return
      }
    }
    if (['bulletList','orderedList'].includes(node.type.name) &&
        node.children.some(item => patientRow(item.firstChild.textContent.trim(),false)?.named)) {
      node.forEach(item => item.forEach(collect))
    } else if (plain(node) && node.children.some(n => n.type.name==='hardBreak')) {
      let start = 0
      for (const line of node.textBetween(0,node.content.size,'','\n').split('\n')) {
        lines.push(node.cut(start,start+line.length))
        start += line.length+1
      }
    } else lines.push(node)
  }
  doc.forEach(collect)
  let inNote = false, found = false
  for (let i=0;i<lines.length;i++) {
    const node = lines[i]
    if (!plain(node)) {
      if (node.attrs.band==='patient') inNote = false
      blocks.push(node)
      continue
    }
    const raw = node.textContent, text = raw.trim()
    const next = lines[i+1]
    const row = patientRow(text,false,next && plain(next) ? next.textContent.trim() : '')
    const label = inNote && section(text)
    const offset = raw.length-raw.trimStart().length
    if (row?.named) {
      found = inNote = true
      let content = Fragment.from(schema.text('Bed ')).append(node.content.cut(offset+row.roomAt))
      if (!row.issue) {
        content = content.append(Fragment.from(schema.text(' '))).append(next.content)
        i++
      }
      blocks.push(schema.node('heading',{level:1,band:'patient'},content))
    } else if (label && label.band!=='dispo') {
      const skip = offset+label.skip
      blocks.push(schema.node('heading',{level:2,band:label.band},node.content.cut(0,skip)))
      if (raw.length>skip) blocks.push(schema.node('paragraph',null,node.content.cut(skip)))
    } else if (label) blocks.push(schema.node('paragraph',{band:label.band},node.content))
    else blocks.push(node)
  }
  return found ? Fragment.fromArray(blocks) : doc.content
}

function readColumns(row, text, headers) {
  const values = cells(text)
  if (headers.length < 3 || values.length < 2) return
  const title = []
  for (let i=1;i<values.length;i++) {
    if (!values[i]) continue
    const label = headers[i] && section(headers[i])
    if (label) row.body.push({label:{...label,skip:0}, text:values[i]})
    else title.push(values[i])
  }
  row.issue = title.join(' · ')
}

function splitPatients(lines, guessing) {
  const patients = [], before = []
  let roster = false, active, headers = []
  for (let i=0;i<lines.length;i++) {
    const line = lines[i], next = lines[i+1]?.text || ''
    if (pageInfo.test(line.text)) continue
    const splitHeader = /^(bed|room|rm)$/i.test(line.text) && columnHeader.test(line.text+' '+next)
    if (splitHeader || columnHeader.test(line.text.replace(/^\|\s*/,''))) {
      headers = splitHeader ? [line.text,next] : cells(line.text)
      if (splitHeader) i++
      roster = true
      continue
    }
    if (roster && /^\|?[: -]+\|[: |\-]+$/.test(line.text)) continue
    const row = patientRow(line.text,roster,next)
    const starts = row && (roster || row.explicit || row.coded || !active?.body.length)
    const guess = guessing && !starts && !pastedSection(line.text,active?.body) &&
      likelyPatient(line.head ?? line.text,next,active?.body,active?.kind)
    if (guess) {
      patients.push(Object.assign(guess,{line}))
      active = guess
      roster = false
    } else if (starts) {
      if (row.explicit && (!/[\t|]/.test(line.text) || patients.some(p => p.bed===row.bed))) roster = false
      if (roster) readColumns(row,line.text,headers)
      if (line.head) row.issue = row.issue.replace(/[\s.;|,]+$/,'')
      if (!row.issue && !row.body.length && next && !pastedSection(next) && !patientRow(next,roster) && !pageInfo.test(next)) {
        row.issue = next
        i++
      }
      row.index = roster
      patients.push(row)
      active = row
    } else {
      const target = active?.body ?? before, label = pastedSection(line.text,target)
      if (label) roster = false
      target.push({...line,label})
    }
  }
  // Some PDFs wrap a long patient heading. Join it only if the index confirms the whole label.
  const signature = (p,issue=p.issue) => (p.bed+' '+issue).replace(/\s+/g,' ').toLowerCase()
  const index = new Set(patients.filter(p => p.index).map(p => signature(p)))
  const details = new Set()
  for (const p of patients) {
    if (p.index) continue
    const continuation = p.body[0]
    if (continuation && !continuation.label && index.has(signature(p,p.issue+' '+continuation.text))) {
      p.issue += ' '+p.body.shift().text
    }
    details.add(signature(p))
  }
  // Never merge notes just because the bed codes match.
  const notes = patients.filter(p => !p.index || !details.has(signature(p)) ||
    p.body.some(line => !/^key:\s*\*\*\*/i.test(line.text)))
  return {notes,before,hasHeader:headers.length>0}
}

// Returns the parts to add. `check` holds the same text read again with possible patients,
// for the person pasting to settle. `content` is missing if the text cannot stand without that.
export function parseRounds(schema, data, slice, plain, inRounds, listField, layout) {
  const lines = linesFromClipboard(schema,data,slice,plain).flatMap(splitLabels)
  // In the dedicated paste field, a compact roster can omit the column headings.
  if (listField && lines.length && lines.every(line => !isAge.test(line.text) && patientRow(line.text,true)?.issue)) {
    lines.unshift({text:'Bed\tPatient'})
  }
  const copy = () => lines.map(line => ({...line}))
  const read = splitPatients(copy()), sure = readable(read,lines,inRounds,listField)
  if (inRounds || (sure && read.notes.length)) {
    const guessed = splitPatients(copy(),true)
    if (guessed.notes.some(note => note.reason)) {
      return {...sure ? buildRounds(schema,read,layout) : {count:0},check:guessed}
    }
  }
  return sure ? buildRounds(schema,read,layout) : undefined
}
function readable({notes,before,hasHeader},lines,inRounds,listField) {
  if (notes.length === 1 && !notes[0].issue && !notes[0].body.length) return false
  if (!notes.length) {
    if (!inRounds || !before.some(line => line.label)) return false
    return before.length > 1 || before[0].label.skip < before[0].text.length
  }
  if (!hasHeader && !notes.some(p => p.explicit || p.coded)) return notes.length > 1 && !before.length
  return hasHeader || notes.length > 1 || notes[0].named || notes[0].body.length || listField ||
    /[:|–—\t]|\s-\s| {2,}/.test(lines[0].text)
}
// Apply the answers for each entry: {keep} returns its lines to the note above, {bed,issue} can be corrected.
export function settleRounds({notes,before},answers) {
  const kept = [], above = [...before]
  notes.forEach((note,i) => {
    const {keep,bed=note.bed,issue=note.issue} = answers[i] ?? {}
    if (keep) (kept.at(-1)?.body ?? above).push(note.line,...note.body)
    else kept.push({...note,bed,issue,body:[...note.body]})
  })
  return {notes:kept,before:above}
}

export function buildRounds(schema, {notes:found,before}, layout) {
  const blocks = [], notes = [...found]
  const text = s => s ? schema.text(s) : null
  const strong = s => schema.text(s,[schema.marks.bold.create()])
  const paragraph = (content,band=null) => blocks.push(schema.node('paragraph',{band},content))
  const heading = (band,level,content) => blocks.push(schema.node('heading',{band,level},content))
  let subsectionCount = 0
  function addBody(body) {
    let run = []
    const flush = () => { blocks.push(...tidyBlocks(schema,run)); run = [] }
    for (const line of body) {
      const {label} = line
      const value = line.text.slice(label?.skip || 0)
      const content = line.content?.cut(label?.skip || 0) ?? Fragment.from(text(value))
      if (!label) {
        const block = schema.node('paragraph',null,content)
        run.push(line.list ? listItem(schema,block,line.list) : block)
        continue
      }
      flush()
      subsectionCount++
      if (label.band === 'dispo') {
        paragraph(Fragment.from(strong('DISPO: ')).append(content),'dispo')
      } else {
        heading(label.band,2,text(label.band==='flags' ? 'Review flags' : sections[label.band]))
        if (value) run.push(schema.node('paragraph',null,content))
      }
    }
    flush()
  }
  addBody(before.filter(line => !/^(?:neuro icu rounds|nicu rounds|patient list)$/i.test(line.text)))
  const blank = notes.some(p => !p.body.length) && createNodeFromContent(patientBody('',[],'','',layout),schema)
  notes.sort(byRoom)
  for (const {bed,issue,body} of notes) {
    heading('patient',1,issue ? [text('Bed '+bed+' '),strong(issue)] : text('Bed '+bed))
    if (!body.length) blank.forEach(node => blocks.push(node))
    else addBody(body)
  }
  return {content:Fragment.fromArray(blocks),count:notes.length,subsectionCount,firstBed:notes[0]?.bed,
    template:notes.length>0 && notes.every(p => !p.body.length)}
}

// The same formatting for a note that is already here. Text, comments, links and times stay.
// Typed section names become headings only if the note has none, so text never changes section.
export function tidyNote(schema,nodes) {
  if (nodes.some(node => node.attrs.band)) return tidyBlocks(schema,nodes)
  const blocks = [], body = []
  for (const node of nodes) {
    const lines = []
    if (node.type.name==='paragraph') {
      let start = 0
      for (const part of node.textBetween(0,node.content.size,'','\n').split('\n')) {
        lines.push(...splitLabels(cutLine({text:part,content:node.content.cut(start,start+part.length)},0)))
        start += part.length+1
      }
    }
    const read = lines.filter(line => line.text).map(line => {
      const label = pastedSection(line.text,body)
      body.push({...line,label})
      return {...line,label}
    })
    if (!read.some(line => line.label)) {
      blocks.push(node)
      continue
    }
    for (const {text,content,label} of read) {
      if (!label || label.band==='dispo') {
        blocks.push(node.type.create({...node.attrs,band:label?.band ?? null},content))
        continue
      }
      const name = text.slice(0,label.skip), from = /^#*\s*/.exec(name)[0].length
      blocks.push(schema.nodes.heading.create({level:2,band:label.band},content.cut(from,name.replace(/[\s:|–—-]+$/,'').length)))
      if (text.length>label.skip) blocks.push(schema.nodes.paragraph.create(null,content.cut(label.skip)))
    }
  }
  return tidyBlocks(schema,blocks)
}
