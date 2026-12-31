import { createNodeFromContent } from '@tiptap/core'
import { DOMParser, Fragment } from '@tiptap/pm/model'
import { patientBody, sections } from './samples.js'
import { withoutAnnotations } from './annotations.js'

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

function linesFromClipboard(schema, data, slice, plain) {
  const text = data?.getData('text/plain') || ''
  const html = !plain && data?.getData('text/html')
  const lines = []
  function add(raw, content) {
    const clean = raw.replace(/\u00a0/g,' ').trim()
    if (!clean) return
    const offset = raw.length-raw.trimStart().length
    lines.push({text:clean,content:content?.cut(offset,offset+clean.length)})
  }
  if (html) {
    // The editor supplies a schema-parsed slice. Use the same parser in the patient dialog.
    if (!slice) {
      const template = document.createElement('template')
      template.innerHTML = html
      slice = withoutAnnotations(DOMParser.fromSchema(schema).parseSlice(template.content))
    }
    slice.content.descendants(node => {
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
        add(line,node.content.cut(start,start+line.length))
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
  for (const line of text.split(/[\r\n\f\u2028\u2029]+/)) add(line)
  return lines
}

const columnHeader = /^(?:bed|room|rm)\s*(?:#|number)?[\s|,:-]+(?:patient|name|primary issue|diagnosis|issue)\b/i
const code = /^(?:[a-z]{1,5}-?)?\d{1,5}(?:-[a-z\d]{1,5})?[a-z]?$/i
const pageInfo = /^(?:page\s+\d+\s+(?:of|\/)\s*\d+|(?:nicu|neuro icu) rounds?\s+\d{1,2}\/\d{1,2}.*\|.*)$/i
const cells = line => line.replace(/^\||\|$/g,'').split(/[\t|]/).map(s => s.trim())

const roomOrder = new Intl.Collator('en',{numeric:true,sensitivity:'base'})
const sortKey = bed => bed.replace(/^(H22|G20)[./-]?(?=\d)/i,'$1-')
export const byRoom = (a,b) => roomOrder.compare(sortKey(a.bed),sortKey(b.bed))

// A single space is enough between these room codes and a surname.
const roomName = /^(\d{4}|(?:H22|G20)(?:(?:\s*[./–—-])?\s*\d+[a-z]?|[./-]?[a-z]\d*)?(?:[-.]\d+)?)(?:\s*[.):|,–—-]\s*|\s+)(\p{L}.*)$/iu
const unit = /^(?:ml|mcg|mg|kg|cc|mEq|mmHg|units?|kcal|hrs?|hours?|am|pm)\b/i

function patientRow(text, inRoster, next='') {
  const line = text.replace(/^(?:[•*|–-]|\d{1,3}[.)])\s+/,'').replace(/[‐‑‒]/g,'-')
  const prefix = /^(?:bed|room|rm)\b[ .:#\t-]*/i.exec(line)
  const rest = line.slice(prefix?.[0].length || 0)
  if (!prefix && /^\d{1,2}:\d{2}\b/.test(rest)) return
  const inline = roomName.exec(rest)
  const named = inline || (next && !section(next) && !pageInfo.test(next) &&
    roomName.exec(rest+' '+next))
  if (named && !unit.test(named[2])) {
    if (!inline && patientRow(next,false)) return
    const bed = named[1].replace(/[\s/–—-]+/,'-').toUpperCase()
    return {bed,issue:inline ? named[2].replace(/\s*\|$/,'').trim() : '',roomAt:text.length-rest.length,
      named:true,explicit:!!prefix,coded:true,body:[]}
  }
  if (named && !prefix) return
  const match = /^([^\s|,:–—]+)(\s*[:|,–—]\s*|\s+-\s+|\s+|$)(.*)$/.exec(rest)
  if (!match || !code.test(match[1])) return
  const [,bed,sep,value] = match
  const issue = value.replace(/\s*\|$/,'').trim()
  const coded = /^[a-z]+(?:-\d+|\d+-\d+)$/i.test(bed)
  const columns = /[\t|:–—]|\s-\s| {2,}/.test(sep)
  if (!prefix && !inRoster && !coded && !columns) return
  return {bed,issue,explicit:!!prefix,coded,body:[]}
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

function splitPatients(lines) {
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
    if (row && (roster || row.explicit || row.coded || !active?.body.length)) {
      if (row.explicit && (!/[\t|]/.test(line.text) || patients.some(p => p.bed===row.bed))) roster = false
      if (roster) readColumns(row,line.text,headers)
      if (!row.issue && !row.body.length && next && !section(next) && !patientRow(next,roster) && !pageInfo.test(next)) {
        row.issue = next
        i++
      }
      row.index = roster
      patients.push(row)
      active = row
    } else {
      const label = section(line.text)
      if (label) roster = false
      const target = active?.body ?? before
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

export function parseRounds(schema, data, slice, plain, inRounds, listField) {
  const lines = linesFromClipboard(schema,data,slice,plain)
  // In the dedicated paste field, a compact roster can omit the column headings.
  if (listField && lines.length && lines.every(line => patientRow(line.text,true)?.issue)) {
    lines.unshift({text:'Bed\tPatient'})
  }
  const {notes,before,hasHeader} = splitPatients(lines)
  if (notes.length === 1 && !notes[0].issue && !notes[0].body.length) return
  if (!notes.length) {
    if (!inRounds || !before.some(line => line.label)) return
    if (before.length === 1 && before[0].label.skip === before[0].text.length) return
  } else if (!hasHeader && !notes.some(p => p.explicit || p.coded)) {
    if (notes.length < 2 || before.length) return
  } else if (!hasHeader && notes.length===1 && !notes[0].named && !notes[0].body.length && !listField && !/[:|–—\t]|\s-\s| {2,}/.test(lines[0].text)) {
    return
  }

  const blocks = []
  const text = s => s ? schema.text(s) : null
  const strong = s => schema.text(s,[schema.marks.bold.create()])
  const paragraph = (content,band=null) => blocks.push(schema.node('paragraph',{band},content))
  const heading = (band,level,content) => blocks.push(schema.node('heading',{band,level},content))
  let subsectionCount = 0
  function addBody(body) {
    for (const line of body) {
      const {label} = line
      const value = line.text.slice(label?.skip || 0)
      const content = line.content?.cut(label?.skip || 0) ?? Fragment.from(text(value))
      if (!label) {
        paragraph(content)
        continue
      }
      subsectionCount++
      if (label.band === 'dispo') {
        paragraph(Fragment.from(strong('DISPO: ')).append(content),'dispo')
      } else {
        heading(label.band,2,text(label.band==='flags' ? 'Review flags' : sections[label.band]))
        if (value) paragraph(content)
      }
    }
  }
  addBody(before.filter(line => !/^(?:neuro icu rounds|nicu rounds|patient list)$/i.test(line.text)))
  const blank = notes.some(p => !p.body.length) && createNodeFromContent(patientBody(),schema)
  notes.sort(byRoom)
  for (const {bed,issue,body} of notes) {
    heading('patient',1,issue ? [text('Bed '+bed+' '),strong(issue)] : text('Bed '+bed))
    if (!body.length) blank.forEach(node => blocks.push(node))
    else addBody(body)
  }
  return {content:Fragment.fromArray(blocks),count:notes.length,subsectionCount,firstBed:notes[0]?.bed,
    template:notes.length>0 && notes.every(p => !p.body.length)}
}
