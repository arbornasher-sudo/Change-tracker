import { readNote, layOut, complete, defaults, readSettings } from './condensed.js'
import { local } from './storage.js'
import { countOf } from './compare-view.js'

export function element(tag,text='',className='') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}
const paperNames = {letter:'letter',a4:'A4'}
const key = 'folio.condensed'
const choices = [
  ['Columns','columns',[['1',1],['2',2],['3',3]]],
  ['Spacing','spacing',[['Tight','tight'],['Normal','normal'],['Open','open']]],
  ['Color','color',[['Full','full'],['Light','light'],['Black and white','mono']]],
  ['Paper','paper',[['Letter','letter'],['A4','a4']]],
]
export function group(name,...children) {
  const box = element('div','','condensedGroup'), row = element('div','','timeChoice')
  row.role = 'group'
  row.ariaLabel = name
  row.append(...children)
  box.append(element('span',name),row)
  return box
}
export function action(name,click,className='') {
  const el = element('button',name,className)
  el.onclick = click
  return el
}
export function checkbox(name,change) {
  const label = element('label','','condensedCheck'), input = element('input')
  input.type = 'checkbox'
  input.onchange = () => change(input.checked)
  label.append(input,element('span',name))
  return {label,input}
}

// A list of patients to include. chosen holds their positions in the note, since beds can repeat.
export function patientChoice(patients,chosen,update) {
  const list = element('details'), summary = element('summary'), all = patients.length
  const every = action('',() => {
    const none = chosen.size===all
    patients.forEach((_,i) => none ? chosen.delete(i) : chosen.add(i))
    update()
  })
  list.append(summary,every)
  const inputs = patients.map(({bed,label},i) => {
    const row = checkbox('Bed '+bed+' · '+label,value => { chosen[value ? 'add' : 'delete'](i); update() })
    list.append(row.label)
    return row.input
  })
  return {list,sync() {
    inputs.forEach((input,i) => input.checked = chosen.has(i))
    summary.textContent = 'Patients: '+(chosen.size===all ? 'all '+all : chosen.size+' of '+all)
    every.textContent = chosen.size===all ? 'Select none' : 'Select all'
  }}
}

// The container holds the pages that print. The dialog shows scaled copies of them.
export function condensedForm({doc,title,date,container,onFull}) {
  const note = readNote(doc), settings = readSettings(local.get(key))
  const chosen = new Set(note.patients.keys())
  const form = element('div','','condensedForm'), status = element('strong')
  const controls = element('div','','condensedSettings'), problem = element('p','','condensedProblem')
  const preview = element('div','','condensedPreview'), paper = element('style')
  const print = element('button','Print / Save as PDF','primary'), whole = element('button','Print full notes','primary')
  status.role = 'status'
  problem.role = 'alert'
  preview.role = 'region'
  preview.ariaLabel = 'Preview'
  preview.tabIndex = 0
  const points = element('span','','points'), syncs = []
  const smaller = action('−',() => resize(-.5)), larger = action('+',() => resize(.5))
  smaller.ariaLabel = 'Smaller text'
  larger.ariaLabel = 'Larger text'
  function resize(step) {
    const size = settings.size+step
    if (size>=7 && size<=11) set('size',size)
  }
  function set(name,value) {
    settings[name] = value
    local.set(key,JSON.stringify(settings))
    update()
  }
  controls.append(group('Text size',smaller,points,larger))
  // A button that stops working keeps the keyboard focus.
  syncs.push(() => {
    points.textContent = settings.size+' pt'
    smaller.ariaDisabled = String(settings.size===7)
    larger.ariaDisabled = String(settings.size===11)
  })
  for (const [label,name,options] of choices) {
    controls.append(group(label,...options.map(([text,value]) => {
      const el = action(text,() => set(name,value))
      syncs.push(() => el.ariaPressed = String(settings[name]===value))
      return el
    })))
  }
  const together = checkbox('Keep patients together',value => set('together',value))
  syncs.push(() => together.input.checked = settings.together)
  controls.append(together.label)
  if (note.patients.length) {
    const {list,sync} = patientChoice(note.patients,chosen,update)
    syncs.push(sync)
    controls.append(list)
  }
  controls.append(action('Reset',() => {
    note.patients.forEach((_,i) => chosen.add(i))
    Object.assign(settings,defaults)
    set('size',defaults.size)
  },'condensedReset'),status,problem,print,whole)
  form.append(controls,preview)
  document.head.append(paper)

  function clear() {
    container.replaceChildren()
    preview.replaceChildren()
    paper.textContent = ''
    // Without this class, any print command gives the full notes.
    document.body.classList.remove('printCondensed')
  }
  function show(message,count=0,offer=false) {
    status.textContent = count ? countOf(count,'page') : ''
    problem.textContent = message
    problem.hidden = !message
    print.hidden = !count
    whole.hidden = !offer
  }
  function fail() {
    clear()
    show('Some text did not fit this layout. Try smaller text or fewer columns, or print the full notes.',0,true)
  }
  function scale() {
    for (const frame of preview.children) {
      const page = frame.firstChild, margin = 28, factor = Math.min(1,(frame.clientWidth-margin)/page.offsetWidth)
      page.style.transform = `scale(${factor})`
      frame.style.height = page.offsetHeight*factor+margin+'px'
    }
  }
  function update() {
    const top = preview.scrollTop
    syncs.forEach(sync => sync())
    clear()
    if (!note.patients.length && !note.general.blocks.length) return show('There is nothing to print yet.')
    if (note.patients.length && !chosen.size) return show('Choose at least one patient.')
    paper.textContent = `@page{size:${paperNames[settings.paper]};margin:.5in}`
    document.body.classList.add('printCondensed')
    let count
    try {
      count = layOut(container,note,{title,date},settings,chosen)
    } catch {
      return fail()
    }
    if (!complete(container,note,chosen)) return fail()
    show('',count)
    for (const page of container.children) {
      const frame = element('div','','previewPage')
      frame.append(page.cloneNode(true))
      preview.append(frame)
    }
    scale()
    preview.scrollTop = top
  }
  print.onclick = () => complete(container,note,chosen) ? window.print() : fail()
  whole.onclick = onFull
  const resized = new ResizeObserver(scale)
  resized.observe(preview)
  return {element:form,update,stop() {
    resized.disconnect()
    clear()
    paper.remove()
  }}
}
