import { headingRoom, byRoom } from './rounds-paste.js'
import { sections } from './samples.js'

export const bandName = band => ({patient:'Summary',dispo:'Dispo',flags:'Review flags'})[band] ?? sections[band] ?? 'Section'
const tidy = text => text.replace(/\s+/g,' ').trim()
const fold = text => tidy(text).toLowerCase()

// Words of a text block with their document positions. Leaf nodes take one character each.
function wordsIn(node,pos,skip=0) {
  const text = node.textBetween(0,node.content.size,'','\n')
  return Array.from(text.slice(skip).matchAll(/\S+/g),({0:word,index}) => {
    const from = pos+1+skip+index
    return {text:word,from,to:from+word.length,block:pos}
  })
}
// Plain lines for comparison. Checkbox state counts as content. Formatting does not.
// part.words lists the same words in the same order with their positions.
function addLines(node,pos,part,prefix='') {
  const {lines,words} = part
  if (node.type.name === 'table') part.tables.push(node.children.map(row => row.childCount))
  if (node.type.name === 'tableRow') {
    const cells = []
    node.forEach((cell,offset,i) => {
      cells.push(tidy(cell.textBetween(0,cell.content.size,' ',' ')))
      if (i) words.push({text:'|'})
      cell.descendants((child,at) => { if (child.isTextblock) words.push(...wordsIn(child,pos+offset+2+at)) })
    })
    part.tableLines.add(lines.length)
    lines.push(cells.join(' | '))
  } else if (node.isTextblock) {
    const start = words.length
    let marked = ''
    for (const [i,raw] of node.textBetween(0,node.content.size,'','\n').split('\n').entries()) {
      if (tidy(raw)) lines.push((i ? '' : marked = prefix)+tidy(raw))
    }
    words.push(...wordsIn(node,pos))
    // A bullet or checkbox has no text of its own, so it is a point before the first word.
    if (marked) words.splice(start,0,{text:marked.trim(),from:pos+1,to:pos+1,block:pos})
  } else node.forEach((child,offset,i) => {
    const mark = node.type.name === 'taskItem' ? (node.attrs.checked ? '☑ ' : '☐ ') : node.type.name === 'listItem' ? '• ' : ''
    addLines(child,pos+1+offset,part,i ? '' : mark || prefix)
  })
}
// Strip the title and its delimiter only. A leading dash in the value may
// be a minus sign and must reach comparison, handoff, exports and AI previews.
export const dispoLabel = /^\s*dispo(?:sition)?\b[\s:|]*/i
export const dispoText = text => tidy(text).replace(dispoLabel,'')
// Split a note into rooms and sections. The first group holds text before any room.
export function outline(doc) {
  const groups = [], seen = new Map()
  let group, part
  function start(band,pos) {
    const count = (seen.get(band) || 0)+1
    seen.set(band,count)
    part = {key:band+':'+count,name:bandName(band),band,pos,lines:[],words:[],tables:[],tableLines:new Set()}
    group.parts.push(part)
  }
  function open(details) {
    group = {...details,parts:[]}
    groups.push(group)
    seen.clear()
    start(details.bed === undefined ? 'text' : 'patient',details.pos ?? 0)
  }
  // No position of its own. The first patient can also start at 0.
  open({label:''})
  part.name = 'Text'
  doc.forEach((node,pos) => {
    const room = headingRoom(node)
    if (room) return open({pos,bed:room.bed,label:room.issue,id:node.attrs.patientId,
      heading:tidy(node.textBetween(0,node.content.size,'','\n')),headingWords:wordsIn(node,pos)})
    const {band} = node.attrs
    if (band) start(band,pos)
    if (band === 'dispo') {
      const text = node.textBetween(0,node.content.size,'','\n')
      if (dispoText(text)) {
        part.lines.push(dispoText(text))
        part.words.push(...wordsIn(node,pos,dispoLabel.exec(text)?.[0].length))
      }
    } else if (!band || fold(node.textContent) !== fold(part.name)) addLines(node,pos,part)
  })
  groups.forEach((g,i) => {
    g.to = groups[i+1]?.pos ?? doc.content.size
    g.parts.forEach((p,j) => p.to = g.parts[j+1]?.pos ?? g.to)
  })
  return groups
}

// Longest common subsequence as [type, value] steps.
function steps(a,b) {
  let from = 0, endA = a.length, endB = b.length
  while (from<endA && from<endB && a[from]===b[from]) from++
  while (endA>from && endB>from && a[endA-1]===b[endB-1]) { endA--; endB-- }
  const out = a.slice(0,from).map(v => ['same',v]), n = endA-from, m = endB-from
  if (n*m > 4e6) {
    // Too large to align in place. Showing both sides whole is still accurate.
    for (let i=from;i<endA;i++) out.push(['del',a[i]])
    for (let j=from;j<endB;j++) out.push(['ins',b[j]])
  } else {
    const width = m+1, table = new Uint16Array((n+1)*width)
    for (let i=n-1;i>=0;i--) for (let j=m-1;j>=0;j--) {
      table[i*width+j] = a[from+i]===b[from+j] ? table[(i+1)*width+j+1]+1 :
        Math.max(table[(i+1)*width+j],table[i*width+j+1])
    }
    let i = 0, j = 0
    while (i<n || j<m) {
      if (i<n && j<m && a[from+i]===b[from+j]) { out.push(['same',a[from+i]]); i++; j++ }
      else if (j===m || (i<n && table[(i+1)*width+j] >= table[i*width+j+1])) out.push(['del',a[from+i++]])
      else out.push(['ins',b[from+j++]])
    }
  }
  for (let i=endA;i<a.length;i++) out.push(['same',a[i]])
  return out
}
// Collect each run of changes as one removal followed by one addition.
function runs(list) {
  const out = []
  let del = [], ins = []
  function flush() {
    if (del.length) out.push({type:'del',items:del})
    if (ins.length) out.push({type:'ins',items:ins})
    del = []; ins = []
  }
  for (const [type,value] of list) {
    if (type === 'del') del.push(value)
    else if (type === 'ins') ins.push(value)
    else {
      flush()
      if (out.at(-1)?.type === 'same') out.at(-1).items.push(value)
      else out.push({type,items:[value]})
    }
  }
  flush()
  return out
}
// Runs of the same, removed and added lines.
export const lineRuns = (before,after) => runs(steps(before,after))
const words = lines => lines.join(' \n ').split(' ')
const join = items => items.join(' ').replace(/ ?\n ?/g,'\n')

// Blocks of unchanged lines, or of changed text split into same, del and ins runs.
// Lines tagged by changedBlocks() are never merged word by word.
export function diffLines(before,after) {
  const blocks = []
  const list = lineRuns(before,after)
  for (let i=0;i<list.length;i++) {
    const {type,items} = list[i], next = list[i+1]
    if (type === 'same') { blocks.push({lines:items}); continue }
    if (type === 'del' && next?.type === 'ins') {
      i++
      const a = words(items), b = words(next.items), parts = runs(steps(a,b))
      const kept = parts.reduce((sum,p) => sum+(p.type==='same' ? p.items.length : 0),0)
      // Interleaving two unrelated sentences is unreadable.
      const whole = items.some(line => /^[\u0001\u0002]/.test(line))
      if (!whole && kept*2 >= Math.max(a.length,b.length)) blocks.push({parts:parts.map(p => ({type:p.type,text:join(p.items)}))})
      else blocks.push({parts:[{type:'del',text:items.join('\n')}]},{parts:[{type:'ins',text:next.items.join('\n')}]})
    } else blocks.push({parts:[{type,text:items.join('\n')}]})
  }
  return blocks
}

const sameBed = (a,b) => byRoom(a,b) === 0
const sameLabel = (a,b) => fold(a.label) === fold(b.label)
// Adding a column can shift every value after it, so a reshaped table is replaced as a whole.
function changedBlocks(a,b) {
  const before = a?.lines || [], after = b?.lines || []
  if (JSON.stringify(a?.tables || []) === JSON.stringify(b?.tables || [])) return diffLines(before,after)
  const tag = (part,side) => part ? part.lines.map((line,i) => part.tableLines.has(i) ? side+line : line) : []
  const clean = text => text.replace(/[\u0001\u0002]/g,'')
  return diffLines(tag(a,'\u0001'),tag(b,'\u0002')).map(block => block.lines ? block :
    {parts:block.parts.map(p => ({...p,text:clean(p.text)}))})
}
// `at` is the matching section of the newer note, or undefined if it has none.
function changedParts(before,after) {
  const keys = [...new Set([...after.parts,...before.parts].map(p => p.key))], changed = []
  if (after.heading !== before.heading) changed.push({name:'Heading',
    at:{band:'heading',pos:after.pos,words:after.headingWords},blocks:diffLines([before.heading],[after.heading])})
  for (const key of keys) {
    const a = before.parts.find(p => p.key===key), b = after.parts.find(p => p.key===key)
    const blocks = changedBlocks(a,b)
    if (blocks.some(block => block.parts)) changed.push({at:b,name:(b || a).name,blocks})
  }
  return changed
}

const alike = (a,b) => a.bed!=='—' && b.bed!=='—' && sameBed(a,b) && sameLabel(a,b)
// Pairs two outlines as a map from new index to old index. Unclear patients are left out.
// A room number alone never pairs two notes. Neither does an ID whose heading was retyped.
export function pairNotes(before,after,confirmed=new Map()) {
  const pairs = new Map([[0,0],...confirmed]), taken = new Set(pairs.values())
  const samePerson = (a,b) => !!a.id && a.id===b.id && sameLabel(a,b)
  for (const test of [samePerson,alike]) after.forEach((g,i) => {
    if (pairs.has(i) || !tidy(g.label || '')) return
    // Count every entry, including pairs already made. Repeats are the reader's choice.
    const hits = before.flatMap((old,j) => j && test(old,g) ? [j] : [])
    const rivals = after.filter((other,k) => k && test(other,g))
    if (hits.length !== 1 || rivals.length !== 1 || taken.has(hits[0])) return
    pairs.set(i,hits[0])
    taken.add(hits[0])
  })
  return pairs
}
// Unclear pairs are listed with candidates for the reader. `confirmed` holds the pairs the reader chose.
export function compareNotes(oldDoc,newDoc,confirmed) {
  const before = outline(oldDoc), after = outline(newDoc), pairs = pairNotes(before,after,confirmed)
  const taken = new Set(pairs.values())
  const free = () => before.map((g,i) => i).filter(i => !taken.has(i))
  const rows = after.map((g,i) => {
    const row = {...g,sections:g.parts,index:i}
    if (pairs.has(i)) {
      const old = before[pairs.get(i)], parts = changedParts(old,g)
      const moved = i && !sameBed(old,g) ? old.bed : undefined
      return {...row,parts,moved,status:parts.length ? 'changed' : 'same'}
    }
    const candidates = free().filter(j => sameBed(before[j],g) || (g.label && sameLabel(before[j],g)) ||
      (g.id && before[j].id===g.id)).map(j => {
      const old = before[j], repeats = before.filter(o => o.bed!==undefined && alike(o,old))
      return {index:j,bed:old.bed,label:old.label,sameBed:sameBed(old,g),sameLabel:sameLabel(old,g),
        entry:repeats.length>1 ? repeats.indexOf(old)+1 : 0}
    })
    return {...row,parts:[],status:'unmatched',candidates}
  })
  const possible = new Set(rows.flatMap(r => (r.candidates || []).map(c => c.index)))
  for (const j of free()) rows.push({...before[j],status:'missing',possible:possible.has(j)})
  return rows
}

const startsWith = (a,b) => !!b && (a+' ').startsWith(b+' ')
const related = (a,b) => startsWith(fold(a),fold(b)) || startsWith(fold(b),fold(a))
// Suggest a match for each row of a new list. Only room and name together are suggested.
// `reason` marks rows the user has to decide.
export function suggestMatches(existing,incoming) {
  return incoming.map(row => {
    const here = existing.filter(p => sameBed(p,row)), named = existing.filter(p => related(p.issue,row.issue))
    const repeated = incoming.filter(p => sameBed(p,row)).length > 1
    // A shared prefix is a hint for review, never enough to carry a note.
    if (here.length===1 && !repeated && row.bed!=='—' && row.issue!=='Untitled patient' &&
        fold(row.issue) && fold(row.issue)===fold(here[0].issue)) return {match:existing.indexOf(here[0])}
    if (here.length > 1 || (here.length && repeated)) return {reason:'Repeated bed'}
    if (named.length) return {reason:'Similar name in bed '+named.map(p => p.bed).join(', ')}
    if (here.length) return {reason:'Bed was '+here[0].issue}
    return {match:-1}
  })
}
