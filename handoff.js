import { headingRoom } from './rounds-paste.js'
import { bandName, outline } from './compare.js'
import { seenToday } from './rounding.js'
import { noteParts, splitSections, split, newPage, finishPages, fitsPages, layOut, complete, squeeze } from './condensed.js'
import { fields } from './export-options.js'
import { countOf } from './compare-view.js'

// One source position per item even if several reasons apply. Shared with the editor.
export function collectItems(doc) {
  const items = []
  let band = 'text'
  doc.forEach((node,offset) => {
    if (headingRoom(node)) band = 'patient'
    else if (node.attrs.band) band = node.attrs.band
    function visit(node,pos) {
      if (node.type.name==='taskItem' && node.attrs.checked) return false
      if (!node.isTextblock) return
      const {parent} = doc.resolve(pos)
      const text = node.textBetween(0,node.content.size,'','\n').trim(), types = []
      if (parent.type.name==='taskItem' && parent.firstChild===node) types.push('task')
      if (band==='flags' && node.attrs.band!=='flags' && !/^(?:none|n\/a|[–—-]+)\.?$/i.test(text)) types.push('flag')
      if (text.includes('***')) types.push('placeholder')
      if (text && types.length) items.push({text,types,band,from:pos+1,to:pos+1+node.content.size,
        task:types.includes('task') ? doc.resolve(pos).before() : null,
        flagged:types.includes('flag'),placeholder:types.includes('placeholder')})
    }
    if (visit(node,offset)!==false) node.descendants((child,pos) => visit(child,offset+1+pos))
  })
  return items
}

// Read each source line once. Keep table cell boundaries, manual headings and checkbox states.
function lines(node,prefix='') {
  if (node.isTextblock) return [prefix+node.textBetween(0,node.content.size,'','\n')]
  if (node.type.name==='tableRow') return [node.children.map(cell => lines(cell).join(' ')).join(' | ')]
  const marker = node.type.name==='taskItem' ? (node.attrs.checked ? '☑ ' : '☐ ') : node.type.name==='listItem' ? '• ' : ''
  return node.children.flatMap((child,i) => lines(child,i ? '' : prefix || marker))
}
export function roster(doc,handoff,byPos) {
  const parts = handoff ? noteParts(doc,splitSections).groups : []
  return outline(doc).map(({pos,bed,label},index) => {
    const {items,waiting,seen} = byPos.get(pos)
    const values = Object.create(null)
    for (const {key,name,nodes} of parts[index]?.parts || []) {
      const rows = values[key] ??= []
      if (name && name.textContent.trim().toLowerCase()!==bandName(key).toLowerCase()) rows.push(name.textContent)
      for (const node of nodes) {
        // Strip just the label. A leading dash can be a minus sign.
        const content = node.attrs.band==='dispo' ?
          [node.textBetween(0,node.content.size,'','\n').replace(/^\s*dispo(?:sition)?\b[\s:|]*/i,'')] : lines(node)
        rows.push(...content.filter(x => x.trim()))
      }
    }
    return {pos,bed,label:label || 'Untitled patient',values,seen:seenToday(seen),
      waiting:waiting.map(s => s.name),items}
  })
}
export const matching = (room,s) => room.items.filter(item => item.types.some(type => s.types.includes(type)))
function itemLines(room,s) {
  const entries = matching(room,s)
  if (!s.grouped) return entries.map(item => item.text)
  const groups = new Map()
  for (const {band,text} of entries) {
    if (!groups.has(band)) groups.set(band,[])
    groups.get(band).push(text)
  }
  return Array.from(groups,([band,group]) => group.map(text => (band==='text' ? 'General' : bandName(band))+': '+text)).flat()
}
function rowsFor(rooms,chosen,s) {
  return Array.from(chosen,i => {
    const room = rooms[i], n = room.waiting.length
    const warning = !n || s.warning==='Off' ? '' : countOf(n,'section')+' carried forward, not reviewed'+
      (s.warning==='Count' ? '' : ' — '+room.waiting.join(', '))
    const values = {...room.values,bed:[room.bed],label:[room.label],items:itemLines(room,s),seen:[room.seen ? 'Yes' : 'No']}
    const cells = s.fields.map(key => {
      const lines = values[key] || []
      return {key,empty:!lines.length,lines:lines.length || s.blank==='Blank' || s.format==='Cards' && s.hideEmpty ? lines : ['—']}
    })
    return {i,cells,warning,heading:'Bed '+room.bed+' · '+room.label}
  })
}
function el(tag,text='',className='') {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}
const marker = s => s.list==='Checkboxes' ? '☐ ' : ''
function cellText({key,lines,empty},s) {
  if (key!=='items' || empty) return lines.join('\n')
  return s.list==='Compact' ? lines.join(' · ') : lines.map(line => marker(s)+line).join('')
}
function value({key,lines,empty},s) {
  if (key!=='items' || s.list==='Compact' || empty)
    return el('span',lines.join(key==='items' ? ' · ' : '\n'))
  const list = el('ul')
  if (s.list==='Checkboxes') list.style.listStyle = 'none'
  for (const line of lines) list.append(el('li',marker(s)+line))
  return list
}
function tableFor(s) {
  const table = el('table'), header = table.createTHead().insertRow()
  const widths = s.fields.map(key => s.widths[key] || (key==='bed' ? 1 : 3))
  const total = widths.reduce((a,b) => a+b,0)
  s.fields.forEach((key,i) => {
    const th = el('th',fields[key])
    th.style.width = 100*widths[i]/total+'%'
    header.append(th)
  })
  table.createTBody()
  return table
}
function tableRow(row,s) {
  const tr = el('tr')
  for (const cell of row.cells) tr.insertCell().append(value(cell,s))
  if (row.warning) tr.lastChild.append(el('small',row.warning))
  return tr
}
function cardBlocks(row,s) {
  const blocks = []
  for (const cell of row.cells.slice(2)) {
    if (s.hideEmpty && cell.empty) continue
    const block = el('div','','sectionStart handField '+cell.key)
    block.append(el('strong',fields[cell.key]+' ','sectionName'),value(cell,s))
    blocks.push(block)
  }
  if (row.warning) blocks.push(el('div',row.warning,'handWarning'))
  return blocks
}
function styleSheet(sheet,s) {
  sheet.classList.add('handoff')
  sheet.style.setProperty('--pad',s.padding+'pt')
  sheet.style.setProperty('--align',s.align)
  sheet.classList.toggle('striped',s.stripes)
  sheet.classList.toggle('borderless',!s.borders)
}
const fits = node => node.scrollHeight<=node.clientHeight

// A tall row continues with its two identity cells repeated, never split between patients.
function paginateTable(container,meta,s,rows,general) {
  let column, sheet, body
  function page() {
    column = newPage(container,meta,s,1).firstChild
    sheet = el('div')
    styleSheet(sheet,s)
    column.append(sheet)
  }
  function startTable() {
    const table = tableFor(s)
    sheet.append(table)
    body = table.tBodies[0]
  }
  page()
  if (general) {
    let p = el('p',general)
    while (p) {
      sheet.append(p)
      if (fits(column)) break
      p = split(p,() => fits(column))
      if (!p) throw new Error('General items too long')
      page()
    }
  }
  if (rows.length) startTable()
  for (const row of rows) {
    let tr = tableRow(row,s)
    tr.dataset.entry = row.i
    while (tr) {
      body.append(tr)
      if (fits(column)) break
      if (tr.previousSibling || body.parentNode.previousSibling) {
        tr.remove()
        if (!body.rows.length) body.parentNode.remove()
      } else {
        const next = tr.cloneNode(true)
        next.className = 'carryRow'
        if (!next.cells[1].querySelector('.added')) next.cells[1].append(el('span',' (cont.)','added'))
        const cells = [...tr.cells].slice(2)
        const originals = cells.map(cell => [...cell.childNodes])
        cells.forEach(cell => cell.replaceChildren())
        if (!fits(column)) throw new Error('Identity does not fit')
        let progress = false
        cells.forEach((cell,j) => {
          cell.append(...originals[j])
          const more = next.cells[j+2]
          more.replaceChildren()
          if (!fits(column)) {
            const rest = split(cell,() => fits(column))
            more.append(...(rest || cell).childNodes)
          }
          if (cell.textContent.trim()) progress = true
        })
        if (!progress || !fits(column)) throw new Error('Row does not fit')
        tr = next
      }
      page()
      startTable()
    }
  }
  finishPages(container,meta,s)
}

function validTable(container,rows,general,s) {
  if (!fitsPages(container)) return false
  const found = [...container.querySelectorAll('.handoff > p')].map(p => p.textContent).join('')
  if (squeeze(found)!==squeeze(general)) return false
  const groups = new Map()
  for (const tr of container.querySelectorAll('tbody tr')) {
    const key = Number(tr.dataset.entry)
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key).push(tr)
  }
  if ([...groups.keys()].join()!==rows.map(r => r.i).join()) return false
  return rows.every(({i,cells,warning}) => cells.every((field,j) => {
    const pieces = groups.get(i).map(tr => {
      const cell = tr.cells[j].cloneNode(true)
      cell.querySelectorAll('.added').forEach(x => x.remove())
      return squeeze(cell.textContent)
    })
    const expected = squeeze(cellText(field,s)+(j===cells.length-1 ? warning : ''))
    return j<2 ? pieces.every(piece => piece===expected) : pieces.join('')===expected
  }))
}

function cardNote(rooms,rows,general,s) {
  const patients = []
  const group = (blocks,source,heading='') => ({heading:heading && el('div',heading,'patientName'),
    blocks:blocks.map(el => ({el})),source:squeeze(source),boxes:''})
  for (const row of rows) {
    const {bed,label} = rooms[row.i]
    const source = row.heading+row.cells.slice(2).filter(c => !s.hideEmpty || !c.empty)
      .map(c => fields[c.key]+cellText(c,s)).join('')+row.warning
    patients[row.i] = {...group(cardBlocks(row,s),source,row.heading),bed,label}
  }
  return {general:group(general ? [el('p',general)] : [],general),patients}
}
export function handoffPages(container,meta,s,rooms,chosen,above) {
  const rows = rowsFor(rooms,chosen,s)
  const items = s.general && s.fields.includes('items') ? itemLines(above,s) : []
  const general = items.length ? 'General: '+items.join('; ') : ''
  if (!rows.length && !general) return null
  const cards = s.format==='Cards'
  const note = cards && cardNote(rooms,rows,general,s)
  if (cards) {
    layOut(container,note,meta,{...s,columns:s.cardColumns},chosen)
  } else paginateTable(container,meta,s,rows,general)
  const verify = () => cards ? complete(container,note,chosen) : validTable(container,rows,general,s)
  return {verify,clipboard:() => clipboard(meta,s,rows,general,cards)}
}

// Unpaginated output. Build only from public fields, never copy private page attributes.
function clipboard(meta,s,rows,general,cards) {
  const rich = el('div'), text = [meta.title,meta.notice].filter(Boolean)
  if (meta.title) rich.append(el('h2',meta.title))
  if (meta.notice) rich.append(el('p',meta.notice))
  if (general) {
    rich.append(el('p',general))
    text.push('',general)
  }
  const table = tableFor(s)
  if (!cards) rich.append(table)
  for (const row of rows) {
    if (cards) rich.append(el('h3',row.heading),...cardBlocks(row,s))
    else table.tBodies[0].append(tableRow(row,s))
    text.push('',row.heading)
    for (const {key,lines} of row.cells.slice(2)) {
      if (!lines.length) continue
      if (key==='items' && s.list!=='Compact' && lines[0]!=='—') text.push(...lines.map(line => (marker(s) || '- ')+line))
      else text.push(fields[key]+': '+lines.join(key==='items' ? ' · ' : ' / '))
    }
    if (row.warning) text.push('('+row.warning+')')
  }
  table.style.borderCollapse = 'collapse'
  for (const cell of table.querySelectorAll('th,td')) {
    cell.style.cssText += `;border:${s.borders ? '1px solid #999' : 'none'};padding:${s.padding}pt;text-align:${s.align};vertical-align:top;white-space:pre-line`
  }
  for (const small of rich.querySelectorAll('small')) small.style.display = 'block'
  for (const field of rich.querySelectorAll('.handField')) field.style.whiteSpace = 'pre-line'
  const html = rich.outerHTML, plain = text.join('\n')
  const parsed = new DOMParser().parseFromString(html,'text/html').body
  // Read each patient back in order, including duplicate beds and repeated values.
  const expected = rows.map(({heading,cells,warning}) => {
    if (!cards) return cells.map(c => cellText(c,s)).join('')+warning
    return heading+cells.slice(2).filter(c => !s.hideEmpty || !c.empty)
      .map(c => fields[c.key]+cellText(c,s)).join('')+warning
  })
  const header = meta.title+meta.notice+general+(cards ? '' : s.fields.map(k => fields[k]).join(''))
  if (squeeze(parsed.textContent)!==squeeze(header+expected.join(''))) throw new Error('Copy mismatch')
  let offset = 0
  for (const {heading,cells,warning} of rows) {
    for (const line of [heading,...cells.slice(2).flatMap(c => c.lines),warning]) {
      const at = plain.indexOf(line,offset)
      if (at<0) throw new Error('Missing value')
      offset = at+line.length
    }
  }
  return {html,plain}
}
