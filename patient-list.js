import { BedDouble, ChevronDown, ChevronRight, CircleCheck, ClipboardCheck, ListTodo, Search, Trash2 } from 'lucide'
import { seenToday } from './rounding.js'
import { countOf } from './compare-view.js'

// Index by physical heading position, never by bed number. Rebuild after edits.
export function patientStatus(rows,items,waiting) {
  const notes = new Map(rows.map(row => [row.pos,{...row,items:[],waiting:[]}]))
  for (const section of waiting) notes.get(section.bed)?.waiting.push(section)
  // Both lists are in document order, including tasks before the first patient.
  let i = 0
  for (const item of items) {
    while (i<rows.length && item.from>=rows[i].to) i++
    if (rows[i] && item.from>rows[i].pos) notes.get(rows[i].pos).items.push(item)
  }
  return [...notes.values()]
}

// Keep the document title at the top of a note. Further down, show the
// patient at the visible caret, or at the top of the viewport while reading.
export function trackPatient({scroll,control,view,open}) {
  let rows = [], active, frame
  const title = control.querySelector('span')
  function select(row) {
    if (active===row) return
    active?.link?.removeAttribute('aria-current')
    active = row
    active?.link?.setAttribute('aria-current','location')
    control.hidden = !row
    title.textContent = row ? 'Bed '+row.bed+' · '+row.issue : ''
    control.title = row ? title.textContent+' · Open patient list' : ''
  }
  function update() {
    frame = null
    if (!rows.length) return select(null)
    const editor = view(), box = scroll.getBoundingClientRect()
    if (editor.hasFocus()) {
      const pos = editor.state.selection.head
      const caret = editor.coordsAtPos(pos)
      if (caret.bottom>box.top && caret.top<box.bottom) {
        return select(rows.find(row => pos>row.pos && pos<row.to))
      }
    }
    // Binary search bounds layout reads on long lists. Rows here are in
    // physical order even when someone edits a bed code without sorting.
    let low = 0, high = rows.length
    while (low<high) {
      const mid = (low+high)>>1
      if (editor.nodeDOM(rows[mid].pos).getBoundingClientRect().top <= box.top+24) low = mid+1
      else high = mid
    }
    select(rows[low-1])
  }
  function schedule() {
    if (!frame && rows.length) frame = requestAnimationFrame(update)
  }
  control.onclick = () => {
    // Ignore a click between replacing the document and the next paint.
    if (active && rows.includes(active)) open(active.pos)
  }
  scroll.addEventListener('scroll',schedule,{passive:true})
  const observer = new ResizeObserver(schedule)
  observer.observe(scroll)
  return {
    schedule,
    reset(notes) {
      rows = notes
      if (rows.length) schedule()
      else select(null)
    },
  }
}

export function patientList({rows,active,focus,passages,excerpt,jump,reveal,remove,element,button,icon,seenLabel}) {
  const panel = element('div','','patientPanel')
  const search = element('label','','patientSearch'), input = element('input','')
  input.type = 'search'
  input.placeholder = input.ariaLabel = 'Find a room or patient'
  search.append(icon(Search),input)
  const filters = element('div','','patientFilters')
  filters.role = 'group'
  filters.ariaLabel = 'Filter patients'
  const table = element('table',''), head = table.createTHead().insertRow()
  head.append(element('th','Bed'),element('th','Patient / primary issue'))
  if (remove) head.append(element('th',''))
  const list = table.createTBody(), repeated = new Set(), beds = new Set()
  for (const row of rows) {
    const key = row.bed.toLowerCase()
    if (beds.has(key)) repeated.add(key)
    beds.add(key)
  }
  const entries = rows.map(row => {
    const {bed,issue,pos,id,sections,items,waiting,seen} = row
    const tr = list.insertRow(), code = tr.insertCell(), detail = tr.insertCell()
    const duplicate = repeated.has(bed.toLowerCase())
    code.textContent = bed
    if (duplicate) code.append(element('small','Repeated bed','duplicate'))
    if (pos===active) tr.setAttribute('aria-current','location')
    const name = button(issue,ChevronRight,() => jump(pos))
    name.className = 'patientJump'
    name.onkeydown = event => {
      if (event.key!=='ArrowDown' && event.key!=='ArrowUp') return
      event.preventDefault()
      const at = visible.findIndex(entry => entry.name===name)
      if (!at && event.key==='ArrowUp') input.focus()
      else visible[at+(event.key==='ArrowDown' ? 1 : -1)]?.name.focus()
    }
    detail.append(name)
    const status = element('div','','patientStatus')
    if (seen) {
      const label = element('small',seenLabel(seen),'seenNote')
      label.hidden = !seenToday(seen)
      label.prepend(icon(CircleCheck))
      status.append(label)
    }
    detail.append(status)
    function disclosure(label,symbol,links,className,description) {
      const group = element('div','',className)
      group.append(...links)
      function show(on) {
        group.hidden = !on
        toggle.ariaExpanded = String(on)
        toggle.ariaLabel = (on?'Hide ':'Show ')+description+' for bed '+bed
        toggle.setAttribute('aria-description',issue+' · '+label)
      }
      const toggle = button(label,symbol,() => show(group.hidden))
      toggle.className = className+'Toggle'
      show(pos===focus && className==='sectionLinks')
      status.append(toggle)
      detail.append(group)
    }
    if (sections.length) disclosure(countOf(sections.length,'section'),ChevronDown,
      sections.map(section => button(section.name,null,() => jump(section.pos))),'sectionLinks','sections')
    if (items.length) disclosure(items.length+' open',ListTodo,
      items.map(item => button(item.text,ChevronRight,() => reveal(item))),'patientTasks','open items')
    if (waiting.length) disclosure(waiting.length+' to review',ClipboardCheck,
      waiting.map(section => button(section.name,ChevronRight,() => jump(section.pos))),'patientReview','carried sections')
    for (const range of passages.filter(link => link.ref===id)) {
      const passage = button(excerpt(range),BedDouble,() => reveal(range))
      passage.className = 'linkedPassage'
      passage.title = 'Go to linked text'
      detail.append(passage)
    }
    if (remove) {
      const trash = button('Remove bed '+bed,Trash2,() => remove(row),true)
      trash.title += ' · '+issue
      trash.setAttribute('aria-description',issue)
      tr.insertCell().append(trash)
    }
    return {row,tr,name,duplicate,text:(bed+' '+issue).toLowerCase()}
  })
  const region = element('div','','patientRows')
  const empty = element('div','','noPatients')
  const clear = button('Clear filters',null,() => { input.value = ''; choose(all); input.focus() })
  empty.append(element('p',rows.length?'No matching patients':'No patients yet'),clear)
  clear.hidden = !rows.length
  region.append(table,empty)
  const result = element('span','','patientResult')
  result.role = 'status'
  panel.append(search,filters,result,region)
  const all = () => true
  const unseen = ({row}) => !seenToday(row.seen)
  const choices = [['All',all],['Unseen',unseen],
    ['Open items',({row}) => row.items.length],['To review',({row}) => row.waiting.length],
    ['Repeated beds',entry => entry.duplicate]]
  let selected, visible
  function choose(test) {
    selected = test
    visible = []
    const term = input.value.trim().toLowerCase().replace(/^bed\s+/,'')
    for (const entry of entries) {
      entry.tr.hidden = !test(entry) || !entry.text.includes(term)
      if (!entry.tr.hidden) visible.push(entry)
    }
    for (const [test,control] of buttons) control.ariaPressed = String(selected===test)
    result.textContent = countOf(visible.length,'patient')+' shown'
    table.hidden = !visible.length
    empty.hidden = !!visible.length
    region.scrollTop = 0
  }
  const buttons = new Map()
  for (const [label,test] of choices) {
    const count = entries.filter(test).length
    if (!count && test!==all && test!==unseen) continue
    const control = button(label,null,() => choose(test))
    control.append(element('b',String(count)))
    control.title = countOf(count,'patient')
    control.disabled = count===0
    buttons.set(test,control)
    filters.append(control)
  }
  search.hidden = filters.hidden = !entries.length
  input.oninput = () => choose(selected)
  input.onkeydown = event => {
    if (event.isComposing || !visible.length) return
    if (event.key==='Enter' && visible.length===1) {
      event.preventDefault()
      visible[0].name.click()
    } else if (event.key==='ArrowDown') {
      event.preventDefault()
      visible[0].name.focus()
    }
  }
  choose(all)
  function newDay() {
    for (const entry of entries) {
      const label = entry.tr.querySelector('.seenNote')
      if (label) label.hidden = unseen(entry)
    }
    const control = buttons.get(unseen), count = entries.filter(unseen).length
    control.querySelector('b').textContent = count
    control.title = countOf(count,'patient')
    control.disabled = !count
    if (selected===unseen) choose(count ? unseen : all)
  }
  return {panel,newDay,show() {
    const current = entries.find(entry => entry.row.pos===focus)
    if (current) current.tr.scrollIntoView({block:'nearest'})
    else if (entries.length && !matchMedia('(pointer: coarse)').matches) input.focus()
  }}
}
