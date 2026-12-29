import { readNote, layOut, complete, defaults } from './condensed.js'
import { countOf } from './compare-view.js'

function element(tag,text='',className='') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}
const paperNames = {letter:'letter',a4:'A4'}

// The container holds the pages that print. The dialog shows scaled copies of them.
export function condensedForm({doc,title,date,container,onFull}) {
  const note = readNote(doc), settings = {...defaults}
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
  controls.append(status,problem,print,whole)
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
    show('Some text did not fit this layout. The full notes layout includes everything.',0,true)
  }
  function scale() {
    for (const frame of preview.children) {
      const page = frame.firstChild, factor = Math.min(1,frame.clientWidth/page.offsetWidth)
      page.style.transform = `scale(${factor})`
      frame.style.height = page.offsetHeight*factor+'px'
    }
  }
  function update() {
    clear()
    if (!note.patients.length && !note.general.blocks.length) return show('There is nothing to print yet.')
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
