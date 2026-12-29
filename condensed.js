import { DOMSerializer } from '@tiptap/pm/model'
import { headingRoom } from './rounds-paste.js'
import { bandName, dispoText } from './compare.js'

// Inches inside half-inch margins, with a little slack for the browser's own rounding.
// The Letter size was checked on an iPad.
export const paperSizes = {letter:{width:7.5,height:9.9},a4:{width:7.27,height:10.59}}
export const defaults = {size:8,columns:2,spacing:'tight',color:'full',paper:'letter',together:false}

const fold = text => text.replace(/\s+/g,' ').trim().toLowerCase()
const squeeze = text => text.replace(/\s+/g,'')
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

// Draw one block without private marks, editing controls or stored attributes.
function draw(node,serializer,roomLabel) {
  const box = element('div','',serializer.serializeNode(node))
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
  box.querySelectorAll('ul[data-type=taskList]').forEach(list => list.className = 'tasks')
  // Column widths belong to the wider editor.
  box.querySelectorAll('colgroup').forEach(group => group.remove())
  box.querySelectorAll('table').forEach(table => table.removeAttribute('style'))
  for (const el of box.querySelectorAll('*')) {
    for (const {name} of [...el.attributes]) if (name.startsWith('data-')) el.removeAttribute(name)
  }
  return box.firstElementChild
}

// Blocks to place in order. A block marked keep must not end a column.
// source and boxes come from the document itself, so complete() does not trust the drawing.
export function readNote(doc) {
  const serializer = DOMSerializer.fromSchema(doc.type.schema)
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
  const roomLabel = id => beds.has(id) ? 'Bed '+beds.get(id) : 'Reassign'
  const paint = node => draw(node,serializer,roomLabel)
  function read({node:heading,room,parts}) {
    const blocks = [], missing = [], kept = heading ? [heading] : []
    for (const {band,name,nodes} of parts) {
      const filled = nodes.filter(hasContent)
      const bare = band==='dispo' ? filled.length<2 && !dispoText(nodes[0].textContent) && !filled.some(n => n!==nodes[0]) :
        !filled.length && (!name || !name.textContent.trim() || fold(name.textContent)===fold(bandName(band)))
      if (bare) {
        if (band) missing.push(bandName(band))
        continue
      }
      const drawn = filled.map(node => ({el:paint(node),keep:node.type.name==='heading'}))
      if (band==='dispo') drawn[0]?.el.classList.add('dispo')
      if (name?.textContent.trim()) {
        const label = element('span','sectionName band-'+band,...paint(name).childNodes)
        if (filled[0]?.type.name==='paragraph') drawn[0].el.prepend(label,' ')
        else drawn.unshift({el:element('div','',label),keep:!!filled.length})
      }
      drawn[0]?.el.classList.add('sectionStart')
      if (band==='flags') drawn.forEach(({el}) => el.classList.add('flags'))
      if (heading && !band) drawn[0]?.el.classList.add('summary')
      blocks.push(...drawn)
      kept.push(...name ? [name] : [],...filled)
    }
    if (heading && missing.length) blocks.push({el:element('p','added nothing','Nothing written: '+missing.join(', ')),keep:false})
    return {bed:room?.bed,label:room?.issue || 'Untitled patient',blocks,
      heading:heading && element('div','patientName',...paint(heading).childNodes),
      source:squeeze(kept.map(node => node.textContent).join('')),
      boxes:kept.map(boxesIn).join('')}
  }
  const [general,...patients] = groups.map(read)
  return {general,patients}
}

const full = column => column.scrollHeight > column.clientHeight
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
    for (let i=0;i<queue.length;i++) {
      column.append(queue[i])
      if (!full(column)) continue
      queue[i].remove()
      const carried = []
      while (column.lastElementChild?.matches('.keep')) {
        carried.unshift(column.lastElementChild)
        column.lastElementChild.remove()
      }
      if (![...column.children].some(el => !el.matches('.continued'))) throw new Error('Does not fit')
      advance()
      if (heading && i>carried.length) {
        const again = element('div','patientName continued added','Bed '+bed+' · '+label+' (cont.)')
        again.dataset.note = key
        column.append(again)
      }
      column.append(...carried,queue[i])
      if (full(column)) throw new Error('Does not fit')
    }
  }
  const some = chosen.size<note.patients.length ? ` · ${chosen.size} of ${note.patients.length} patients` : ''
  pages.forEach((page,i) => {
    page.lastElementChild.append(element('span','',title+(title.includes(date) ? '' : ' · '+date)+some),
      element('span','',`Page ${i+1} of ${pages.length}`))
  })
  return pages.length
}

// True when every word and checkbox of the chosen notes is on the pages, in order and inside its column.
export function complete(container,note,chosen) {
  for (const column of container.querySelectorAll('.sheetColumn')) {
    if (full(column) || column.scrollWidth>column.clientWidth) return false
  }
  return groupsOf(note,chosen).every(([key,{source,boxes}]) => {
    let text = '', marks = ''
    for (const block of container.querySelectorAll(`[data-note="${key}"]`)) {
      const copy = block.cloneNode(true)
      if (copy.matches('.added')) continue
      marks += [...copy.querySelectorAll('.checkbox')].map(el => el.textContent).join('')
      copy.querySelectorAll('.added').forEach(el => el.remove())
      text += copy.textContent
    }
    return squeeze(text)===source && marks===boxes
  })
}
