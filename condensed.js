import { DOMSerializer } from '@tiptap/pm/model'
import { headingRoom } from './rounds-paste.js'
import { bandName, dispoText } from './compare.js'

// Inches inside half-inch margins, with a little slack for the browser's own rounding.
// The Letter size was checked on an iPad.
export const paperSizes = {letter:{width:7.5,height:9.9},a4:{width:7.27,height:10.59}}
export const defaults = {size:8,columns:2,spacing:'tight',color:'full',paper:'letter',together:false}

const allowed = {size:Array.from({length:9},(_,i) => 7+i/2),columns:[1,2,3],spacing:['tight','normal','open'],
  color:['full','light','mono'],paper:['letter','a4'],together:[true,false]}
// Saved settings may be damaged or come from another version.
export function readSettings(text) {
  let saved
  try { saved = JSON.parse(text) } catch { /* Use the defaults. */ }
  return Object.fromEntries(Object.entries(defaults).map(([name,value]) =>
    [name,allowed[name].includes(saved?.[name]) ? saved[name] : value]))
}

const fold = text => text.replace(/\s+/g,' ').trim().toLowerCase()
export const squeeze = text => text.replace(/\s+/g,'')
function element(tag,className='',...children) {
  const el = document.createElement(tag)
  if (className) el.className = className
  el.append(...children)
  return el
}
const unwrap = el => el.replaceWith(...el.childNodes)

function hasContent(node) {
  let found = !!node.textContent.trim()
  node.descendants(child => { if (['table','taskItem'].includes(child.type.name)) found = true })
  return found || ['table','taskItem'].includes(node.type.name)
}
// Checkbox states in order. They have no text of their own.
function boxesIn(node) {
  let boxes = ''
  node.descendants(child => { if (child.type.name==='taskItem') boxes += child.attrs.checked ? '☑' : '☐' })
  return boxes
}

// Rows can end up in different columns, so a cell spanning rows becomes one cell with blank ones below it.
function separateRows(table) {
  const rows = [...table.rows]
  rows.forEach((row,i) => {
    for (const cell of [...row.cells]) {
      const span = Math.min(cell.rowSpan || rows.length,rows.length-i)
      cell.removeAttribute('rowspan')
      if (span<2) continue
      const start = [...row.cells].slice(0,cell.cellIndex).reduce((n,c) => n+c.colSpan,0)
      for (const below of rows.slice(i+1,i+span)) {
        const blank = element('td','spanned')
        blank.colSpan = cell.colSpan
        let at = 0, next = null
        for (const other of below.cells) {
          if (at>=start) { next = other; break }
          at += other.colSpan
        }
        below.insertBefore(blank,next)
      }
    }
  })
}
// Draw one block without private marks, editing controls or stored attributes.
function draw(node,serializer,roomLabel) {
  const box = element('div','',serializer.serializeNode(node))
  // Timed text needs its white background on dark bars, as in the editor.
  box.querySelectorAll('span[style*="color"] time').forEach(time => time.replaceWith(element('span','timed',...time.childNodes)))
  box.querySelectorAll('time,[data-comment]').forEach(unwrap)
  for (const link of box.querySelectorAll('[data-room-link]')) {
    if (link.nextSibling?.dataset?.roomLink === link.dataset.roomLink) continue
    link.after(element('span','added linkedRoom',' ['+roomLabel(link.dataset.roomLink)+']'))
  }
  box.querySelectorAll('[data-room-link]').forEach(unwrap)
  for (const item of box.querySelectorAll('li[data-type=taskItem]')) {
    const checked = item.dataset.checked==='true'
    item.className = checked ? 'task done' : 'task'
    item.querySelector('label').replaceWith(element('span','added checkbox',checked ? '☑' : '☐'))
  }
  // Like blank paragraphs, a run of blank lines carries no text. Keep one.
  const breaks = [], walker = document.createTreeWalker(box,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
  let line = 0
  while (walker.nextNode()) {
    const {currentNode:next} = walker
    if (next.nodeName==='BR') { if (++line>2) breaks.push(next) }
    else if (next.nodeType===Node.TEXT_NODE ? next.data.trim() : next.matches('p,pre,h1,h2,h3,li,td,th')) line = 0
  }
  breaks.forEach(el => el.remove())
  box.querySelectorAll('ul[data-type=taskList]').forEach(list => list.className = 'tasks')
  // Column widths belong to the wider editor.
  box.querySelectorAll('colgroup').forEach(group => group.remove())
  box.querySelectorAll('table').forEach(table => {
    table.removeAttribute('style')
    separateRows(table)
  })
  for (const el of box.querySelectorAll('*')) {
    for (const {name} of [...el.attributes]) if (name.startsWith('data-')) el.removeAttribute(name)
  }
  return box.firstElementChild
}

// The note as patients and sections, shared with the formatted export. The first group is text above any patient.
// pick can leave parts out, and the text to check against then covers only what is left.
export function noteParts(doc,pick=parts => parts) {
  const beds = new Map(), groups = [{parts:[{nodes:[]}]}]
  doc.forEach(node => {
    const room = headingRoom(node), {band} = node.attrs
    if (room) {
      if (node.attrs.patientId) beds.set(node.attrs.patientId,room.bed)
      groups.push({node,room,parts:[{nodes:[]}]})
    } else if (band==='dispo') groups.at(-1).parts.push({band,nodes:[node]})
    else if (band) groups.at(-1).parts.push({band,name:node,nodes:[]})
    else groups.at(-1).parts.at(-1).nodes.push(node)
  })
  for (const group of groups) {
    group.parts = pick(group.parts)
    const missing = new Set(), printed = new Set()
    for (const part of group.parts) {
      const {band,name,nodes} = part
      part.filled = nodes.filter(hasContent)
      part.bare = band==='dispo' ? part.filled.length<2 && !dispoText(nodes[0].textContent) && !part.filled.some(n => n!==nodes[0]) :
        !part.filled.length && (!name || !name.textContent.trim() || fold(name.textContent)===fold(bandName(band)))
      if (band) (part.bare ? missing : printed).add(bandName(band))
    }
    group.nothing = [...missing].filter(name => !printed.has(name))
    const kept = [...group.node ? [group.node] : [],...group.parts.filter(part => !part.bare)
      .flatMap(({name,filled}) => [...name ? [name] : [],...filled])]
    // Read from the document itself, so checks against these do not trust the drawing.
    group.source = squeeze(kept.map(node => node.textContent).join(''))
    group.boxes = kept.map(boxesIn).join('')
  }
  return {groups,roomLabel:id => beds.has(id) ? 'Bed '+beds.get(id) : 'Reassign'}
}

// Blocks to place in order. A block marked keep must not end a column.
export function readNote(doc) {
  const serializer = DOMSerializer.fromSchema(doc.type.schema), {groups,roomLabel} = noteParts(doc)
  const paint = node => draw(node,serializer,roomLabel)
  function read({node:heading,room,parts,nothing,source,boxes}) {
    const blocks = []
    for (const {band,name,filled,bare} of parts) {
      if (bare) continue
      const drawn = filled.map(node => ({el:paint(node),keep:node.type.name==='heading'}))
      if (band==='dispo') drawn[0]?.el.classList.add('dispo')
      if (name) {
        // A heading with its text deleted still separates sections, so name it.
        const label = name.textContent.trim() ? element('span','sectionName band-'+band,...paint(name).childNodes) :
          element('span','added sectionName band-'+band,bandName(band))
        if (filled[0]?.type.name==='paragraph') drawn[0].el.prepend(label,' ')
        else drawn.unshift({el:element('div','',label),keep:!!filled.length})
      }
      drawn[0]?.el.classList.add('sectionStart')
      if (band==='flags') drawn.forEach(({el}) => el.classList.add('flags'))
      if (heading && !band && filled[0]?.type.name==='paragraph') drawn[0].el.classList.add('summary')
      blocks.push(...drawn)
    }
    if (heading && nothing.length) blocks.push({el:element('p','added nothing','Nothing written: '+nothing.join(', ')),keep:false})
    return {bed:room?.bed,label:room?.issue || 'Untitled patient',blocks,
      heading:heading && element('div','patientName',...paint(heading).childNodes),
      source,boxes}
  }
  const [general,...patients] = groups.map(read)
  return {general,patients}
}

const full = column => column.scrollHeight > column.clientHeight

// Largest count from 0 to max that passes, when every smaller count passes too.
function most(max,passes) {
  let low = 0, high = max
  while (low<high) {
    const middle = Math.ceil((low+high)/2)
    if (passes(middle)) low = middle
    else high = middle-1
  }
  return low
}
// A piece with only a section name or checkbox says nothing by itself.
function hollow(el) {
  if (el.matches('tr,td,th') || el.querySelector('li,tr')) return false
  const copy = el.cloneNode(true)
  copy.querySelectorAll('.sectionName,.added').forEach(x => x.remove())
  return !copy.textContent.trim()
}
// Leave what fits in el and return the rest, or null with el unchanged if nothing fits.
// Table rows are divided only when force is set, for a row taller than a column.
export function split(el,fits,force=false) {
  if (el.nodeType===Node.TEXT_NODE) {
    const {data} = el, breaks = Array.from(data.matchAll(/\s+(?=\S)/g),m => m.index+m[0].length)
    const count = most(breaks.length,n => { el.data = data.slice(0,breaks[n-1]); return fits() })
    el.data = count ? data.slice(0,breaks[count-1]) : data
    return count ? new Text(data.slice(breaks[count-1])) : null
  }
  if (el.matches('.sectionName,.added')) return null
  if (el.matches('tr')) return force ? splitRow(el,fits) : null
  const children = [...el.childNodes], rest = el.cloneNode(false)
  const count = most(children.length,n => { el.replaceChildren(...children.slice(0,n)); return fits() })
  el.replaceChildren(...children.slice(0,count))
  const next = children[count]
  let part = null
  if (next) {
    children[count] = next.cloneNode(true)
    el.append(next)
    part = split(next,fits,force)
    if (!part) next.remove()
  }
  if (!el.childNodes.length || hollow(el)) {
    el.replaceChildren(...children)
    return null
  }
  rest.append(...part ? [part] : next ? [next] : [],...children.slice(count+1))
  if (part?.nodeName==='LI') part.classList.add('more')
  if (el.matches('ol')) rest.start = el.start+el.children.length-(part ? 1 : 0)
  return rest
}
function splitRow(row,fits) {
  const cells = [...row.children], rest = row.cloneNode(false), kept = []
  rest.classList.add('more')
  const contents = cells.map(cell => [...cell.childNodes])
  cells.forEach(cell => cell.replaceChildren())
  // Measure each cell alone, since the tallest sets the height of the row.
  cells.forEach((cell,i) => {
    cell.append(...contents[i])
    let more = cell.cloneNode(false)
    if (!fits()) {
      const part = split(cell,fits,true)
      if (part) more = part
      else more.append(...cell.childNodes)
    }
    rest.append(more)
    kept.push([...cell.childNodes])
    cell.replaceChildren()
  })
  cells.forEach((cell,i) => cell.append(...kept[i]))
  if (kept.some(nodes => nodes.length)) return rest
  cells.forEach((cell,i) => cell.append(...contents[i]))
  return null
}
const groupsOf = (note,chosen) => [['general',note.general],...note.patients.map((p,i) => [i,p]).filter(([i]) => chosen.has(i))]

// Fill fixed-size pages, column by column. Returns the number of pages.
export function layOut(container,note,{title,date},settings,chosen) {
  const {width,height} = paperSizes[settings.paper]
  const pages = [], columns = []
  let at = -1, column
  container.replaceChildren()
  function addPage() {
    const page = element('section','sheetPage color-'+settings.color+' spacing-'+settings.spacing)
    page.style.cssText = `width:${width}in;height:${height}in;font-size:${settings.size}pt`
    if (!pages.length) {
      page.append(element('div','sheetTitle added',element('strong','',title),...title.includes(date) ? [] : [' · '+date]))
    }
    const area = element('div','sheetColumns')
    for (let i=0;i<settings.columns;i++) area.append(element('div','sheetColumn'))
    page.append(area,element('div','sheetFooter added'))
    container.append(page)
    pages.push(page)
    columns.push(...area.children)
  }
  function advance() {
    if (++at === columns.length) addPage()
    column = columns[at]
  }
  advance()
  for (const [key,{bed,label,heading,blocks}] of groupsOf(note,chosen)) {
    const queue = [...heading ? [{el:heading,keep:true}] : [],...blocks].map(({el,keep}) => {
      const copy = el.cloneNode(true)
      copy.dataset.note = key
      if (keep) copy.classList.add('keep')
      return copy
    })
    if (settings.together && heading && column.childElementCount) {
      const together = () => {
        column.append(...queue)
        const fits = !full(column)
        queue.forEach(block => block.remove())
        return fits
      }
      if (!together()) {
        const here = at
        let whole
        // The title shortens the first page, so try up to a column of a later one.
        do { advance(); whole = together() } while (!whole && at<settings.columns)
        // A patient longer than a column is divided anyway, so start in the space left.
        if (!whole) column = columns[at = here]
      }
    }
    for (let block of queue) {
      while (block) {
        column.append(block)
        if (!full(column)) break
        const placed = [...column.children].slice(0,-1).filter(el => !el.matches('.continued'))
        const fresh = !placed.some(el => !el.matches('.keep'))
        // A name moves as a whole unless it is taller than a column.
        const rest = block.matches('.keep') && !fresh ? null : split(block,() => !full(column),fresh)
        const carried = []
        if (!rest) {
          block.remove()
          if (!fresh) while (column.lastElementChild.matches('.keep')) {
            carried.unshift(column.lastElementChild)
            column.lastElementChild.remove()
          }
          else if (!placed.length) throw new Error('Does not fit')
        }
        advance()
        if (heading && block!==queue[0] && !carried.includes(queue[0])) {
          const again = element('div','patientName continued added','Bed '+bed+' · '+label+' (cont.)')
          again.dataset.note = key
          column.append(again)
        }
        column.append(...carried)
        block = rest || block
      }
    }
  }
  // Trying to keep a patient together can leave an unused last page.
  if (!pages.at(-1).querySelector('[data-note]')) pages.pop().remove()
  const some = chosen.size<note.patients.length ? `${chosen.size} of ${note.patients.length} patients · ` : ''
  pages.forEach((page,i) => {
    page.lastElementChild.append(element('span','',title+(title.includes(date) ? '' : ' · '+date)),
      element('span','',some+`Page ${i+1} of ${pages.length}`))
  })
  return pages.length
}

// True when every word and checkbox of the chosen notes is on the pages, in order and inside its column.
export function complete(container,note,chosen) {
  for (const column of container.querySelectorAll('.sheetColumn')) {
    if (full(column) || column.scrollWidth>column.clientWidth) return false
    // Text wider than its cell would print over the next one.
    if ([...column.querySelectorAll('td,th')].some(cell => cell.scrollWidth>cell.clientWidth)) return false
  }
  return groupsOf(note,chosen).every(([key,{source,boxes}]) => {
    const all = element('div')
    for (const block of container.querySelectorAll(`[data-note="${key}"]:not(.added)`)) all.append(block.cloneNode(true))
    // Read a divided row cell by cell, as in the note.
    let row
    for (const next of all.querySelectorAll('tr')) {
      if (row && next.matches('.more')) {
        [...next.cells].forEach((cell,i) => row.cells[i]?.append(...cell.childNodes))
        next.remove()
      } else row = next
    }
    const marks = [...all.querySelectorAll('.checkbox')].map(el => el.textContent).join('')
    all.querySelectorAll('.added').forEach(el => el.remove())
    return squeeze(all.textContent)===source && marks===boxes
  })
}
