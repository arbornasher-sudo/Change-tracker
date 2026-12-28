import { headingRoom, byRoom } from './rounds-paste.js'
import { sections } from './samples.js'

export const bandName = band => ({patient:'Summary',dispo:'Dispo',flags:'Review flags'})[band] ?? sections[band] ?? 'Section'
const tidy = text => text.replace(/\s+/g,' ').trim()
const fold = text => tidy(text).toLowerCase()

// Plain lines for comparison. Checkbox state counts as content. Formatting does not.
function addLines(node,lines,prefix='') {
  if (node.type.name === 'tableRow') {
    lines.push(node.children.map(cell => tidy(cell.textBetween(0,cell.content.size,' ',' '))).join(' | '))
  } else if (node.isTextblock) {
    for (const raw of node.textBetween(0,node.content.size,'','\n').split('\n')) {
      if (tidy(raw)) lines.push(prefix+tidy(raw))
      prefix = ''
    }
  } else node.forEach((child,_,i) => {
    const mark = node.type.name === 'taskItem' ? (node.attrs.checked ? '☑ ' : '☐ ') : node.type.name === 'listItem' ? '• ' : ''
    addLines(child,lines,i ? '' : mark || prefix)
  })
}
export const dispoText = text => tidy(text).replace(/^dispo(?:sition)?\b[\s:|–—-]*/i,'')

// Split a note into rooms and sections. The first group holds text before any room.
export function outline(doc) {
  const groups = [], seen = new Map()
  let group, part
  function start(band) {
    const count = (seen.get(band) || 0)+1
    seen.set(band,count)
    part = {key:band+':'+count,name:bandName(band),band,lines:[]}
    group.parts.push(part)
  }
  function open(details) {
    group = {...details,parts:[]}
    groups.push(group)
    seen.clear()
    start(details.bed === undefined ? 'text' : 'patient')
  }
  open({label:''})
  part.name = 'Text'
  doc.forEach((node,pos) => {
    const room = headingRoom(node)
    if (room) return open({pos,bed:room.bed,label:room.issue,heading:tidy(node.textContent)})
    const {band} = node.attrs
    if (band) start(band)
    if (band === 'dispo') {
      const text = dispoText(node.textContent)
      if (text) part.lines.push(text)
    } else if (!band || fold(node.textContent) !== fold(part.name)) addLines(node,part.lines)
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
const words = lines => lines.join(' \n ').split(' ')
const join = items => items.join(' ').replace(/ ?\n ?/g,'\n')

// Blocks of unchanged lines, or of changed text split into same, del and ins runs.
export function diffLines(before,after) {
  const blocks = []
  const list = runs(steps(before,after))
  for (let i=0;i<list.length;i++) {
    const {type,items} = list[i], next = list[i+1]
    if (type === 'same') { blocks.push({lines:items}); continue }
    if (type === 'del' && next?.type === 'ins') {
      i++
      const a = words(items), b = words(next.items), parts = runs(steps(a,b))
      const kept = parts.reduce((sum,p) => sum+(p.type==='same' ? p.items.length : 0),0)
      // Interleaving two unrelated sentences is unreadable.
      if (kept*2 >= Math.max(a.length,b.length)) blocks.push({parts:parts.map(p => ({type:p.type,text:join(p.items)}))})
      else blocks.push({parts:[{type:'del',text:items.join('\n')}]},{parts:[{type:'ins',text:next.items.join('\n')}]})
    } else blocks.push({parts:[{type,text:items.join('\n')}]})
  }
  return blocks
}

const sameBed = (a,b) => byRoom(a,b) === 0
const sameLabel = (a,b) => fold(a.label) === fold(b.label)
const flat = group => JSON.stringify(group.parts.map(p => p.lines))

function changedParts(before,after) {
  const keys = [...new Set([...after.parts,...before.parts].map(p => p.key))], changed = []
  if (after.heading !== before.heading) changed.push({name:'Heading',blocks:diffLines([before.heading],[after.heading])})
  for (const key of keys) {
    const a = before.parts.find(p => p.key===key), b = after.parts.find(p => p.key===key)
    const blocks = diffLines(a?.lines || [],b?.lines || [])
    if (blocks.some(block => block.parts)) changed.push({name:(b || a).name,blocks})
  }
  return changed
}
const none = group => ({parts:[],heading:group.heading})

// A room number alone never pairs two notes. Unclear pairs are listed separately with an
// optional candidate that the reader can confirm. `confirmed` maps new index to old index.
export function compareNotes(oldDoc,newDoc,confirmed=new Map()) {
  const before = outline(oldDoc), after = outline(newDoc), pairs = new Map([[0,0],...confirmed])
  const taken = new Set(pairs.values())
  const free = () => before.map((g,i) => i).filter(i => !taken.has(i))
  const alike = (a,b) => sameBed(a,b) && sameLabel(a,b)
  function pair(test) {
    after.forEach((g,i) => {
      if (pairs.has(i)) return
      const hits = free().filter(j => test(before[j],g))
      const rivals = after.filter((other,k) => !pairs.has(k) && hits.some(j => test(before[j],other)))
      if (hits.length !== 1 || rivals.length !== 1) return
      pairs.set(i,hits[0])
      taken.add(hits[0])
    })
  }
  pair((a,b) => alike(a,b) && flat(a) === flat(b))
  pair(alike)
  const rows = after.map((g,i) => {
    if (pairs.has(i)) {
      const parts = changedParts(before[pairs.get(i)],g)
      return {...g,parts,status:parts.length ? 'changed' : 'same'}
    }
    const hits = free().filter(j => sameBed(before[j],g) || sameLabel(before[j],g))
    return {...g,status:'new',index:i,parts:changedParts(none(g),g),
      candidates:hits.map(j => ({index:j,bed:before[j].bed,label:before[j].label}))}
  })
  for (const j of free()) rows.push({...before[j],pos:undefined,status:'removed',parts:changedParts(before[j],none(before[j]))})
  return rows
}

const startsWith = (a,b) => !!b && (a+' ').startsWith(b+' ')
const related = (a,b) => startsWith(fold(a),fold(b)) || startsWith(fold(b),fold(a))
// Suggest a match for each row of a new list. Only room and name together are suggested.
// `reason` marks rows the user has to decide.
export function suggestMatches(existing,incoming) {
  return incoming.map(row => {
    const here = existing.filter(p => sameBed(p,row)), named = existing.filter(p => related(p.issue,row.issue))
    const both = here.filter(p => named.includes(p))
    const repeated = incoming.filter(p => sameBed(p,row)).length > 1
    if (both.length === 1 && here.length === 1 && !repeated) return {match:existing.indexOf(both[0])}
    if (here.length > 1 || (here.length && repeated)) return {reason:'Repeated bed'}
    if (named.length) return {reason:'Similar name in bed '+named.map(p => p.bed).join(', ')}
    if (here.length) return {reason:'Bed was '+here[0].issue}
    return {match:-1}
  })
}
