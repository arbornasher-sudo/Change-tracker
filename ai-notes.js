import { sections as sectionNames } from './samples.js'
import { dispoLabel, outline, pairNotes, lineRuns } from './compare.js'
import { noteParts } from './condensed.js'
import { linesOf, cut, layout } from './formatted.js'
import { section } from './rounds-paste.js'
import { intervalKey } from './ai-agent.js'

// Section names used in requests, with the band each one has in the note.
const bands = new Map([['ONE-LINER',null],...['INTERVAL HISTORY','NEURO','CV','RESP','RENAL/GU','GI','ENDO','HEME','ID','L/D/A']
  .map((key,i) => [key,String(i)]),['DISPO','dispo'],['REVIEW FLAGS','flags']])
export const sectionKeys = [...bands.keys()]
export { intervalKey }
export const changesTitle = 'CHANGES SINCE EARLIER NOTE'
// The kind of section a name in a reply stands for, as in statusSections().
export const bandOf = key => bands.get(key) ?? 'patient'
const keyOf = band => sectionKeys.find(key => bands.get(key)===(band ?? null))

// Struck-out text is marked, so it is never read as current.
function say(runs) {
  let text = '', struck = false
  for (const run of runs.filter(run => !run.dropped)) {
    if (!!run.strike!==struck) text += '~~'
    struck = !!run.strike
    text += run.text
  }
  return text+(struck ? '~~' : '')
}
const marks = {'☑':'[x] ','☐':'[ ] '}
function write(blocks) {
  return blocks.flatMap(({type,rows,runs,indent=0,marker}) => type==='table' ?
    rows.map(cells => cells.filter(cell => !cell.covered).map(cell => write(cell.blocks).join(' ')).join(' | ')) :
    // Numbers made by a numbered list are not clinical values.
    ['  '.repeat(Math.max(0,indent-1))+(marker ? marks[marker.text] || '- ' : '')+say(runs)])
    .map(line => line.replace(/\u00a0/g,' ').trimEnd()).filter(line => line.trim())
}
const lines = runs => write(runs.map(line => ({type:'line',runs:line})))

// What a section heading says beyond its name, such as "Resp: PEEP 5".
function headingText(node,band) {
  const runs = linesOf(node), found = section(node.textContent)
  if (!node.textContent.trim()) return []
  return lines(found?.band===band ? [cut(runs[0],found.skip)[1],...runs.slice(1)] : runs)
}
function readParts({parts}) {
  const read = []
  for (const {band,name,nodes} of parts) {
    let text, body = nodes
    if (band==='dispo') {
      const [first,...rest] = linesOf(nodes[0]), label = dispoLabel.exec(nodes[0].textContent)?.[0].length ?? 0
      text = lines([cut(first,label)[1],...rest])
      body = nodes.slice(1)
    } else text = name ? headingText(name,band) : []
    text.push(...write(layout(body)))
    const key = keyOf(band), same = read.find(part => part.key===key)
    if (key && !same) read.push({key,head:name || (band==='dispo' ? nodes[0] : null),nodes:body,lines:text})
    else {
      // A repeated or unknown section joins an earlier one.
      const part = same || read.at(-1)
      part.nodes = [...part.nodes,...name ? [name] : [],...nodes]
      part.lines.push(...text)
    }
  }
  return read
}
const annotated = node => {
  let found = false
  node.descendants(child => { found ||= child.marks.some(mark => ['comment','roomLink'].includes(mark.type.name)) })
  return found
}
const styled = node => {
  let found = false
  node.descendants(child => { found ||= child.type.name==='table' || child.marks.some(mark => ['highlight','textStyle'].includes(mark.type.name)) })
  return found || node.type.name==='table'
}
// Each patient's note as labelled plain text, in document order. Headings and annotations are left out.
export function readSources(doc) {
  return noteParts(doc).groups.slice(1).map(group => {
    const parts = readParts(group)
    // The request combines repeated labels. Retain the physical blocks as well so
    // keeping a section can never move a repeated heading past another system.
    const physical = [], seen = new Set(), repeated = new Set()
    for (const {band,name,nodes} of group.parts) {
      const key = keyOf(band) ?? physical.at(-1)?.key
      if (seen.has(key)) repeated.add(key)
      seen.add(key)
      physical.push({key,nodes:name ? [name,...nodes] : nodes})
    }
    const sections = parts.filter(part => part.lines.length).map(({key,lines}) => ({key,text:lines.join('\n')}))
    return {bed:group.room.bed,label:group.room.issue || 'Untitled patient',parts,sections,physical,repeated,
      heading:group.node,text:sectionText(sections)}
  })
}
export const sectionText = sections => sections.map(({key,text}) => '['+key+']\n'+text).join('\n\n')
// What a replacement takes out of the note besides text.
export function losses({parts},accepted) {
  const body = parts.filter(({key}) => accepted.has(key)).flatMap(part => [...part.head ? [part.head] : [],...part.nodes])
  return [...body.some(annotated) ? ['comments and room links'] : [],...body.some(styled) ? ['colors, highlights and tables'] : []]
}

// Lines removed and added in each section, read the same way as the note that is sent.
function changedLines(before,after) {
  const read = ({sections}) => new Map(sections.map(({key,text}) => [key,text.split('\n').map(line => line.trim())]))
  const [was,is] = [read(before),read(after)]
  return sectionKeys.flatMap(key => {
    const lines = lineRuns(was.get(key) || [],is.get(key) || []).filter(({type}) => type!=='same')
      .flatMap(({type,items}) => items.map(line => (type==='del' ? 'removed: ' : 'added: ')+line))
    return lines.length ? [{key,lines}] : []
  })
}
// Filter structured changes before rendering. Removed text may itself look
// like a heading, so never infer section boundaries from a rendered request.
export function changeText(groups=[],excluded) {
  const lines = groups.filter(({key})=>!excluded.has(key)).flatMap(({key,lines})=>[key,...lines])
  return lines.length ? '['+changesTitle+']\n'+lines.join('\n') : ''
}
// Changes for each patient, in the order of readSources(). An empty array means no change.
// Undefined means that the earlier note has no clear match for this patient.
export function readChanges(earlier,doc) {
  const before = readSources(earlier), pairs = pairNotes(outline(earlier),outline(doc))
  return readSources(doc).map((source,i) => {
    // The first group of an outline is text before any patient.
    const old = before[pairs.get(i+1)-1]
    return old && changedLines(old,source)
  })
}

const plain = [[/[→⟶➔]/g,'->'],[/≥/g,'>='],[/≤/g,'<='],[/[×✕]/g,'x'],[/[–—−‐‑]/g,'-'],[/[•·▪◦‣]/g,'-'],[/[‘’]/g,"'"],
  [/[“”]/g,'"'],[/±/g,'+/-'],[/[µμ]/g,'u'],[/…/g,'...'],[/[\u00a0\u2009\u202f]/g,' '],[/\r\n?/g,'\n']]
export const toPlain = text => plain.reduce((done,[from,to]) => done.replace(from,to),text)

// Share insertion order between preview and editor. A template may have
// empty headings in a different order from the standard system list.
function orderedParts(parts,texts) {
  const order = [...parts], rank = key => sectionKeys.indexOf(key)
  for (const key of sectionKeys) {
    if (texts.has(key) && !order.some(part => part.key===key))
      order.splice(order.findLastIndex(other => rank(other.key)<rank(key))+1,0,{key})
  }
  return order
}
// A section that did not come back keeps its original text.
export function complete(source,reply) {
  const texts = new Map(), kept = []
  for (const {key,text} of reply) {
    const clean = toPlain(text).split('\n').map(line => line.trimEnd()).filter(line => line.trim()).join('\n')
    if (clean) texts.set(key,clean)
  }
  for (const {key,text} of source.sections) {
    if (texts.has(key)) continue
    texts.set(key,text)
    kept.push(key)
  }
  const keys = new Set(orderedParts(source.physical ?? source.sections,texts).map(p=>p.key))
  return {kept,sections:[...keys].filter(key=>texts.has(key)).map(key=>({key,text:texts.get(key)}))}
}

// Numbers inside these names are not values.
const names = /\b(?:(?:sp|fi|pbt|p[av]?c?|et?c|s[vc]v|c)o2|o2|(?:cm)?h2o|hco3|mgso4|k?po4)(?![a-z0-9])/gi
const doses = new Map([['mg','mg'],['mcg','mcg'],['ug','mcg'],['ng','ng'],['kg','kg'],['gm','g'],['gram','g'],['grams','g'],
  ['meq','mEq'],['mmol','mmol'],['unit','units'],['units','units'],['iu','units'],['ml','mL'],['cc','mL'],['liter','L'],['liters','L']])
const single = new Map([['g','g'],['L','L'],['U','units'],['u','units']])
const rates = [[/^(?:h|hr|hrs|hour|hours)$/i,'hr'],[/^(?:min|minute)$/i,'min'],[/^(?:d|day)$/i,'day'],[/^(?:s|sec|second)$/i,'sec'],[/^kg$/i,'kg']]
// The dose unit after a number. Laboratory units such as mg/dL can be left out, so they do not count.
function doseAfter(text) {
  const word = /^ ?([a-z]+)/i.exec(text), unit = word && (doses.get(word[1].toLowerCase()) || single.get(word[1]))
  if (!unit) return {unit:'',length:0}
  let length = word[0].length, name = unit
  for (let next; (next = /^(?:\s?\/\s?|\s+per\s+)([a-z]+)/i.exec(text.slice(length)));) {
    const rate = rates.find(([form]) => form.test(next[1]))
    if (!rate) return /^\s?\//.test(next[0]) ? {unit:'',length:0} : {unit:name,length}
    name += '/'+rate[1]
    length += next[0].length
  }
  return {unit:name,length}
}
// Every number with its comparison, sign and dose unit, plus checkboxes and *** placeholders.
export function readValues(text) {
  const blank = found => ' '.repeat(found.length)
  // Same length as the text, so positions still match.
  const flat = text.replace(/[–—−]/g,'-').replace(/[µμ]/g,'u').replace(/\u00a0/g,' ').replace(/<?-+>|→/g,blank).replace(names,blank)
  const values = [], token = /\*{3,}|\[[ xX]\]|((?:<=|>=|[<>≤≥]|\b(?:less|greater|more) than\b)\s*)?((?<![\w)%\]/.-])-)?((?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:[.:/]\d+)*|\.\d+)/gi
  for (const found of flat.matchAll(token)) {
    const [whole,compare,minus,number] = found, from = found.index
    if (!number) {
      values.push({key:whole[0]==='*' ? '***' : whole.toLowerCase(),from,to:from+whole.length})
      continue
    }
    const {unit,length} = doseAfter(flat.slice(from+whole.length))
    const sign = (compare || '').trim().toLowerCase().replace('≤','<=').replace('≥','>=').replace('less than','<').replace(/(greater|more) than/,'>')
    values.push({key:sign+(minus || '')+number.replace(/,/g,'')+(unit && ' '+unit),from,to:from+whole.length+length})
  }
  return values
}
const count = text => readValues(text).reduce((all,{key}) => all.set(key,(all.get(key) || 0)+1),new Map())
// Marks for both texts. A value on one side only is gone or added. One repeated a different number of times is fewer.
// `known` is all current text a value can come from. A value found only in `changes` is earlier: its text was removed.
export function compareValues(source,result,{known=source,changes='',repeats=(key,was,is) => was!==is}={}) {
  const [was,is,there,past] = [source,result,known,changes].map(count)
  const mark = (text,other,missing) => readValues(text).flatMap(({key,from,to}) => {
    const kind = !other.has(key) ? missing(key) : was.has(key) && repeats(key,was.get(key),is.get(key)) && 'fewer'
    return kind ? [{key,from,to,kind}] : []
  })
  const sourceMarks = mark(source,is,() => 'gone'), resultMarks = mark(result,there,key => past.has(key) ? 'earlier' : 'added')
  const list = (marks,kind) => [...new Set(marks.filter(mark => mark.kind===kind).map(mark => mark.key))]
  return {missing:list(sourceMarks,'gone'),added:list(resultMarks,'added'),earlier:list(resultMarks,'earlier'),
    fewer:list(sourceMarks,'fewer'),sourceMarks,resultMarks}
}
// Both texts for review with their marks. `only` is a reply that holds Interval history alone.
export function checkNote({text,changes,sections:old},sections,only) {
  const result = noteText(sections), beside = before => [before,changes].filter(Boolean).join('\n\n')
  if (only) {
    const before = sectionText(old.filter(({key}) => key===intervalKey))
    return {before:beside(before),after:result,...compareValues(before,result,{known:text,changes,repeats:() => false})}
  }
  // Interval history repeats values of other sections, so more of them there is expected. Fewer is not.
  const others = sections => count(sections.filter(({key}) => key!==intervalKey).map(({text}) => text).join('\n'))
  const [was,is] = [others(old),others(sections)]
  const repeats = changes ? (key,before,after) => after<before || was.get(key)!==is.get(key) : undefined
  return {before:beside(text),after:result,...compareValues(text,result,{changes,repeats})}
}

const headed = new Set(['INTERVAL HISTORY','CV','RESP','RENAL/GU','GI','ENDO','HEME','ID','L/D/A','DISPO'])
const titles = {DISPO:'Dispo','REVIEW FLAGS':'Review flags'}
const problem = /^\s*# /
// The condensed note as lines. A title is the bold start of a line: a section name, or a whole problem line.
function noteLines(sections) {
  return sections.flatMap(({key,text},i) => {
    const body = text.split('\n'), before = sections[i-1]?.key
    const gap = i && (['ONE-LINER','INTERVAL HISTORY','NEURO'].includes(before) || ['NEURO','L/D/A'].includes(key) ||
      (key==='DISPO' && before!=='L/D/A')) ? [{text:''}] : []
    if (key==='ONE-LINER') return [...gap,...body.map(text => ({text}))]
    if (key==='NEURO') return [...gap,{title:key,under:true,text:''},
      ...body.flatMap((text,n) => n && text.startsWith('# ') ? [{text:''},{text}] : [{text}])]
    const title = titles[key] || key, under = headed.has(key)
    // A list or problem heading starts on its own line.
    return /^(?:- |\[[ x]\] )/.test(body[0]) ? [...gap,{title,under,text:':'},...body.map(text => ({text}))] :
      [...gap,{title,under,text:': '+body[0]},...body.slice(1).map(text => ({text}))]
  }).map(line => problem.test(line.text) ? {title:line.text,text:''} : line)
}
export const noteText = sections => noteLines(sections).map(({title='',text}) => title+text).join('\n')
// Where noteText() is bold.
export function noteBold(sections) {
  let at = 0
  return noteLines(sections).flatMap(({title='',text}) => {
    const from = at
    at += title.length+text.length+1
    return title ? [{from,to:from+title.length}] : []
  })
}
export function noteHtml(sections) {
  const box = document.createElement('div')
  for (const {title,under,text} of noteLines(sections)) {
    const line = document.createElement('p')
    line.style.margin = '0'
    if (title) {
      const bold = document.createElement('b'), inner = under ? document.createElement('u') : bold
      inner.append(title)
      if (under) bold.append(inner)
      line.append(bold)
    }
    line.append(text)
    if (!line.textContent) line.append(document.createElement('br'))
    box.append(line)
  }
  return box
}

// Plain lines as paragraphs, bullets and checkboxes. Text is never read as markup.
export function blocksFrom(schema,text) {
  const {paragraph,bulletList,listItem,taskList,taskItem} = schema.nodes, blocks = []
  const p = (text,bold) => paragraph.create(null,text ? schema.text(text,bold ? [schema.marks.bold.create()] : []) : null)
  for (const line of text.split('\n')) {
    const task = /^\s*(?:- )?\[([ xX])\]\s+(.*)$/.exec(line), bullet = !task && /^\s*- (.*)$/.exec(line)
    if (!task && !bullet) {
      blocks.push(p(line.trim(),problem.test(line)))
      continue
    }
    const type = task ? taskList : bulletList
    const item = task ? taskItem.create({checked:task[1]!==' '},p(task[2].trim())) : listItem.create(null,p(bullet[1].trim()))
    const last = blocks.at(-1)?.type===type ? blocks.pop() : type.create()
    blocks.push(last.copy(last.content.addToEnd(item)))
  }
  return blocks
}
// The nodes of one patient's note after a replacement. Section headings and kept sections are the same nodes as before.
function replacement(schema,source,{sections,kept}) {
  const {heading,paragraph} = schema.nodes, bold = [schema.marks.bold.create()]
  const old = new Map(source.parts.map(part => [part.key,part]))
  const texts = new Map(sections.map(({key,text}) => [key,text]))
  const order = orderedParts(source.physical,texts)
  const nodes = order.flatMap(({key,nodes}) => {
    const part = old.get(key), band = bands.get(key)
    if (!texts.has(key) || kept.includes(key) || source.repeated.has(key)) return nodes
    const text = texts.get(key)
    if (key==='DISPO') {
      const [first,...rest] = text.split('\n')
      return [paragraph.create({...part?.head?.attrs,band},[schema.text('DISPO:',bold),schema.text(' '+first)]),
        ...rest.length ? blocksFrom(schema,rest.join('\n')) : []]
    }
    const body = blocksFrom(schema,text)
    if (key==='ONE-LINER') return body
    const usual = band==='flags' ? 'Review flags' : sectionNames[band]
    if (!part) return [heading.create({level:2,band},schema.text(usual)),...body]
    // Text typed in the heading was sent with the section, so only its name stays.
    if (!headingText(part.head,band).length) return [part.head,...body]
    const typed = part.head.textContent, found = section(typed)
    const name = found?.band===band ? typed.slice(0,found.skip).replace(/[\s:|–—-]+$/,'') : usual
    return [heading.create(part.head.attrs,schema.text(name)),...body]
  })
  return nodes
}
// Replace only what differs, so untouched headings and sections keep their edit times.
export function replaceNote(tr,{from,to},source,result) {
  const old = []
  tr.doc.nodesBetween(from,to,node => { old.push(node); return false })
  replaceBlocks(tr,from,old,replacement(tr.doc.type.schema,source,result))
  return tr
}
// Put `next` in place of the blocks `old`, which start at `from`. Returns false if they are the same nodes.
export function replaceBlocks(tr,from,old,next) {
  const edits = []
  let i = 0, at = from, fresh = []
  for (const node of [...next,null]) {
    const same = node ? old.indexOf(node,i) : old.length
    if (same<0) {
      fresh.push(node)
      continue
    }
    const end = old.slice(i,same).reduce((sum,{nodeSize}) => sum+nodeSize,at)
    if (fresh.length || end>at) edits.push([at,end,fresh])
    at = end+(node?.nodeSize ?? 0)
    i = same+1
    fresh = []
  }
  // The last edit comes first, so earlier positions stay right.
  for (const [start,end,nodes] of edits.reverse()) tr.replaceWith(start,end,nodes)
  return edits.length>0
}
