import { action, element, group, checkbox } from './condensed-view.js'
import { readNote, layOut, complete, margin } from './condensed.js'
import { roster, matching, handoffPages } from './handoff.js'
import { preferences, choices, bands, sectionNames, categories, fields, keys } from './export-options.js'
import { byRoom } from './rounds-paste.js'
import { countOf } from './compare-view.js'
import { privacyKinds } from './ai-agent.js'

function box(className,...children) {
  const node = element('div','',className)
  node.append(...children)
  return node
}
const row = (...children) => box('exportRow',...children)
function select(name,options,change) {
  const node = element('select')
  node.ariaLabel = name
  for (const option of options) {
    const [value,label] = Array.isArray(option) ? option : [option,option]
    node.add(new Option(label,value))
  }
  node.onchange = () => change(node.value)
  return node
}
function input(name,type,change) {
  const node = element('input')
  node.type = type
  node.ariaLabel = node.placeholder = name
  node.oninput = () => change(node.value)
  return node
}
const patientName = p => 'Bed '+p.bed+' · '+p.label
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b)

export function exportForm({handoff,doc,byPos,onPatient,title,date,time,container,onFull,onCopy,cancelCopy}) {
  const {base,builtins,custom,settings:s,save} = preferences(handoff)
  const [general,...rooms] = roster(doc,handoff,byPos)
  const all = rooms.map((_,i) => i), chosen = new Set(all), overrides = new Map()
  const defaultOrder = handoff ? 'Bed order' : 'Document order'
  let order = all.slice(), sort = defaultOrder, active = builtins[0], verify, clipboard, snapshot
  const controls = box('exportControls'), preview = box('exportPreview'), paper = element('style')
  const status = element('strong'), summary = element('span'), problem = element('div','','condensedProblem')
  const notice = element('div','','exportNotice'), syncs = [], compare = box('layoutResults')
  const privacy = element('p','','privacyHint')
  const print = action('Print / Save as PDF',() => { if (valid()) window.print(); else fail() },'primary')
  const whole = action('Print full notes',onFull,'primary')
  const copy = action('Copy',() => copyTo(false),'primary'), plain = action('Copy plain text',() => copyTo(true))
  const actions = row(...handoff ? [copy,plain] : [],print,whole)
  status.role = 'status'
  problem.role = 'alert'
  notice.ariaLive = 'polite'
  preview.role = 'region'
  preview.ariaLabel = 'Preview'
  preview.tabIndex = 0
  const sheetClass = handoff ? 'printHandoff' : 'printCondensed'
  const temporaryTitle = input('Temporary title','text',refresh), subtitle = input('Subtitle','text',refresh)
  temporaryTitle.maxLength = subtitle.maxLength = 160
  const sync = fn => syncs.push(fn)
  const reset = action('Reset',() => {
    Object.assign(s,structuredClone(base))
    active = builtins[0]
    temporaryTitle.value = subtitle.value = ''
    overrides.clear()
    resetPatients()
    update()
  })
  function update() {
    if (s.orientation==='portrait') s.columns = Math.min(s.columns,3)
    notice.textContent = save() ? '' : 'Preferences could not be saved in this browser.'
    refresh()
  }
  function set(key,value) { s[key] = value; update() }
  function toggle(label,key) {
    const item = checkbox(label,value => set(key,value))
    sync(() => item.input.checked = s[key])
    return item.label
  }
  function choose(label,key,options=choices[key]) {
    const node = select(label,options,v => {
      const numeric = typeof base[key]==='number' || (['gap','patientGap'].includes(key) && v!=='Auto')
      set(key,numeric ? Number(v) : v)
    })
    sync(() => node.value = s[key])
    return box('exportField',element('span',label),node)
  }
  function buttons(label,key,options) {
    return group(label,...options.map(([name,value]) => {
      const b = action(name,() => set(key,value))
      sync(() => {
        b.ariaPressed = String(s[key]===value)
        b.hidden = key==='columns' && value===4 && s.orientation==='portrait'
      })
      return b
    }))
  }
  function when(node,test) { sync(() => node.hidden = !test()); return node }
  function panel(name,params=[],extra) {
    const body = box('exportPanel')
    const head = action(name,() => { body.hidden = !body.hidden; head.ariaExpanded = String(!body.hidden) },'exportDisclosure')
    body.role = 'group'
    body.ariaLabel = name
    head.ariaLabel = name
    head.ariaExpanded = 'false'
    body.hidden = true
    if (params.length || extra) body.append(action('Reset '+name.toLowerCase(),() => {
      for (const k of params) s[k] = structuredClone(base[k])
      extra?.()
      update()
    },'resetGroup'))
    controls.append(head,body)
    return body
  }
  function include(name,key,id) {
    const item = checkbox(name,checked => {
      s[key] = checked ? [...s[key],id] : s[key].filter(x => x!==id)
      if (key==='sections') s[key] = bands.filter(k => s[key].includes(k))
      if (key==='types') s[key] = Object.keys(categories).filter(k => s[key].includes(k))
      update()
    })
    sync(() => item.input.checked = s[key].includes(id))
    return item.label
  }

  // Presets hold configuration only. Selection, overrides and title text live for one dialog.
  function applyPreset(p) {
    active = p
    Object.assign(s,structuredClone(active.settings))
    overrides.clear()
    update()
  }
  const preset = select('Preset',[],v => {
    applyPreset([...builtins,...custom][Number(v)])
  })
  const modified = action('Reapply',() => applyPreset(active),'modified')
  modified.title = 'Restore this preset and clear individual overrides'
  const name = input('Preset name','text',() => {})
  name.maxLength = 60
  const message = element('div')
  message.ariaLive = 'polite'
  function editPreset(mode) {
    const value = name.value.trim()
    message.textContent = ''
    if (mode==='Save' || mode==='Rename') {
      if (!value || [...builtins,...custom].some(p => p.name.toLowerCase()===value.toLowerCase())) {
        message.textContent = 'Choose a unique preset name.'
        return
      }
      if (mode==='Save') {
        active = {name:value,settings:structuredClone(s)}
        custom.push(active)
      } else active.name = value
    } else if (mode==='Update') active.settings = structuredClone(s)
    else {
      custom.splice(custom.indexOf(active),1)
      active = builtins[0]
    }
    name.value = ''
    update()
    if (!notice.textContent) message.textContent = mode==='Delete' ? 'Preset removed.' : 'Preset saved.'
  }
  const manage = box('exportPanel',element('span','Use a nonclinical name. Patient choices, overrides and titles are never saved.'),
    name,row(action('Save as',() => editPreset('Save')),action('Duplicate',() => {
      name.value = (active.name.slice(0,54)+' copy')
      editPreset('Save')
    })),when(row(...['Rename','Update','Delete'].map(mode => action(mode,() => editPreset(mode)))),() => !active.builtin),message)
  manage.hidden = true
  const manageButton = action('Manage',() => {
    manage.hidden = !manage.hidden
    manageButton.ariaExpanded = String(!manage.hidden)
  })
  manageButton.ariaExpanded = 'false'
  controls.append(row(element('strong','Preset'),modified,manageButton),preset,manage)
  sync(() => {
    const presets = [...builtins,...custom]
    if (!same([...preset.options].map(o => o.text),presets.map(p => p.name))) {
      preset.replaceChildren(...presets.map((p,i) => new Option(p.name,i)))
    }
    preset.value = presets.indexOf(active)
    modified.hidden = same(active.settings,s) && !overrides.size
    modified.textContent = 'Modified · Reapply'
  })

  const search = input('Search patients','search',filter)
  const list = element('details'), listTitle = element('summary'), patients = box('exportPatients')
  function resetPatients() {
    chosen.clear()
    all.forEach(i => chosen.add(i))
    sort = defaultOrder
    order = all.slice()
    search.value = ''
    filter()
  }
  function filter() {
    const q = search.value.toLowerCase().trim()
    for (const node of patients.children) node.hidden = !patientName(rooms[node.dataset.index]).toLowerCase().includes(q)
  }
  function selectPatients(test) {
    const next = all.filter(i => test(rooms[i],i))
    chosen.clear()
    next.forEach(i => chosen.add(i))
    refresh()
  }
  const unit = p => p.bed.match(/^(?:H22|G20)(?=[./ -]?\d|$)|^[a-z]+\d+(?=[./ -])/i)?.[0]?.toUpperCase()
  const units = [...new Set(rooms.map(unit).filter(Boolean))]
  const quick = select('Select patients by', [['','Select by…'],['items','Open items'],['waiting','Carried forward'],['seen','Seen today'],
    ['unseen','Unseen today'],...units.map(u => ['unit:'+u,u])],v => {
    if (!v) return
    quick.value = ''
    selectPatients(p => v==='items' ? (handoff ? matching(p,s) : p.items).length : v==='waiting' ? p.waiting.length :
      v==='seen' ? p.seen : v==='unseen' ? !p.seen : unit(p)===v.slice(5))
  })
  const ordering = select('Patient order',['Document order','Bed order','Manual order'],v => { sort = v; refresh() })
  let dragged
  function move(i,to) {
    if (to<0 || to>=order.length) return
    sort = 'Manual order'
    order.splice(order.indexOf(i),1)
    order.splice(to,0,i)
    refresh()
  }
  const entries = rooms.map((room,i) => {
    const item = checkbox(patientName(room),checked => { chosen[checked ? 'add' : 'delete'](i); refresh() })
    const handle = element('span','⠿','moveHandle')
    handle.draggable = true
    handle.title = 'Drag to reorder'
    const node = row(handle,item.label)
    node.dataset.index = i
    handle.ondragstart = e => { dragged = i; e.dataTransfer.setData('text/plain',String(i)) }
    handle.ondragend = () => dragged = undefined
    node.ondragover = e => e.preventDefault()
    node.ondrop = e => { e.preventDefault(); if (dragged!=null) move(dragged,order.indexOf(i)) }
    for (const [dir,step] of [['↑',-1],['↓',1]]) {
      const b = action(dir,() => { move(i,order.indexOf(i)+step); b.focus() })
      b.ariaLabel = 'Move '+patientName(room)+(step<0 ? ' up' : ' down')
      node.append(b)
    }
    sync(() => item.input.checked = chosen.has(i))
    return node
  })
  list.append(listTitle,search,row(action('Select all',() => selectPatients(() => true)),action('Select none',() => selectPatients(() => false)),
    action('Invert',() => selectPatients((_,i) => !chosen.has(i)))),quick,ordering,patients,action('Reset patients',() => { resetPatients(); refresh() }))
  if (rooms.length) controls.append(list)
  sync(() => {
    listTitle.textContent = 'Patients · '+chosen.size+' of '+all.length
    ordering.value = sort
    if (sort!=='Manual order') order = sort==='Bed order' ? all.slice().sort((a,b) => byRoom(rooms[a],rooms[b])) : all.slice()
    if (order.some((i,j) => entries[i]!==patients.children[j])) patients.replaceChildren(...order.map(i => entries[i]))
  })

  if (handoff) {
    controls.append(buttons('Format','format',[['Table','Table'],['Cards','Cards']]))
    const fieldsPanel = panel('Handoff fields',['fields','widths','general','warning','hideEmpty','blank'])
    const fieldList = box('fieldList')
    fieldsPanel.append(element('span','Bed and primary issue stay first. Adjust relative column widths in table mode.'),fieldList)
    const nodes = new Map()
    for (const id of keys) {
      const fixed = ['bed','label'].includes(id)
      const field = row(fixed ? element('strong',fields[id]) : include(fields[id],'fields',id))
      const width = select(fields[id]+' width',[1,2,3,4].map(n => [n,n+'×']),v => { s.widths[id] = Number(v); update() })
      sync(() => width.value = s.widths[id] || (id==='bed' ? 1 : 3))
      field.append(when(width,() => s.format==='Table' && s.fields.includes(id)))
      if (!fixed) for (const step of [-1,1]) {
        const b = action(step===1 ? '↓' : '↑',() => {
          const i = s.fields.indexOf(id)
          s.fields.splice(i,1)
          s.fields.splice(i+step,0,id)
          update()
          field.querySelector('input').focus()
        })
        b.ariaLabel = 'Move '+fields[id]+(step===1 ? ' down' : ' up')
        sync(() => b.disabled = s.fields.indexOf(id)+step<2 || s.fields.indexOf(id)+step>=s.fields.length)
        field.append(when(b,() => s.fields.includes(id)))
      }
      nodes.set(id,field)
    }
    sync(() => {
      const next = [...s.fields,...keys.filter(id => !s.fields.includes(id))].map(k => nodes.get(k))
      if (next.some((node,i) => fieldList.children[i]!==node)) {
        const focus = document.activeElement
        fieldList.replaceChildren(...next)
        if (fieldList.contains(focus)) focus.focus()
      }
    })
    fieldsPanel.append(choose('Review warning','warning'),toggle('General open items','general'),
      when(toggle('Hide empty fields','hideEmpty'),() => s.format==='Cards'),choose('Empty cells','blank'))
    const tasks = panel('Open items',['types','list','grouped'])
    tasks.append(...Object.entries(categories).map(([id,label]) => include(label,'types',id)),choose('Item style','list'),
      toggle('Group by section','grouped'),action('Select patients with matching items',() => selectPatients(p => matching(p,s).length)))
  } else {
    const contents = panel('Contents',['sections','above','links','empty','emphasize'],() => overrides.clear())
    const mode = select('Contents',['Full note','Selected sections','Individual patients'],v => {
      if (v==='Full note') { s.sections = bands.slice(); s.above = true; overrides.clear() }
      if (v==='Selected sections') overrides.clear()
      selection.hidden = v==='Full note'
      individual.hidden = v!=='Individual patients'
      refresh()
    })
    const selection = box('exportStack',element('strong','Global sections'),...bands.map(k => include(sectionNames[k],'sections',k)))
    const target = select('Customize patient',rooms.map((p,i) => [i,patientName(p)]),refresh)
    function changeOverride(k,v) {
      const i = Number(target.value), obj = overrides.get(i) || {}
      if (v==='inherit') delete obj[k]
      else obj[k] = v==='include'
      if (Object.keys(obj).length) overrides.set(i,obj)
      else overrides.delete(i)
      refresh()
    }
    const detail = element('span')
    const individual = box('exportStack individualSettings',element('strong','Patient overrides'),detail,target,...bands.map(k => {
      const option = select(sectionNames[k]+' override',[['inherit','Inherit'],['include','Include'],['exclude','Exclude']],v => changeOverride(k,v))
      sync(() => {
        const v = overrides.get(Number(target.value))?.[k]
        option.options[0].text = s.sections.includes(k) ? 'Inherit · on' : 'Inherit · off'
        option.value = v==null ? 'inherit' : v ? 'include' : 'exclude'
      })
      return box('exportField',element('span',sectionNames[k]),option)
    }),action('Revert patient',() => { overrides.delete(Number(target.value)); refresh() }),
      action('Clear all overrides',() => { overrides.clear(); refresh() }))
    sync(() => {
      detail.textContent = countOf(overrides.size,'patient')+' customized'
      for (const i of all) {
        const label = patientName(rooms[i])+(overrides.has(i) ? ' · customized' : '')+(chosen.has(i) ? '' : ' · excluded')
        if (target.options[i].text!==label) target.options[i].text = label
      }
      if (overrides.size) mode.value = 'Individual patients'
      else if (s.sections.length!==bands.length && mode.value==='Full note') mode.value = 'Selected sections'
      selection.hidden = mode.value==='Full note'
      individual.hidden = mode.value!=='Individual patients' || !rooms.length
    })
    contents.append(mode,individual,selection,toggle('Text above the first patient','above'),toggle('Linked room labels','links'),
      toggle('Emphasize open items','emphasize'),choose('Empty sections','empty'))
    sync(() => mode.options[2].disabled = !rooms.length)
    const resetMode = () => mode.value = 'Full note'
    reset.addEventListener('click',resetMode,true)
    contents.firstChild.addEventListener('click',resetMode,true)
    preset.addEventListener('change',resetMode,true)
    modified.addEventListener('click',resetMode,true)
  }

  const points = element('span','','points')
  function resize(step) {
    const b = action(step<0 ? '−' : '+',() => {
      if (choices.size.includes(s.size+step)) set('size',s.size+step)
    })
    b.ariaLabel = (step<0 ? 'Smaller' : 'Larger')+' text'
    sync(() => b.ariaDisabled = String(!choices.size.includes(s.size+step)))
    return b
  }
  sync(() => points.textContent = s.size+' pt')
  controls.append(group('Text size',resize(-.5),points,resize(.5)))
  const cards = () => !handoff || s.format==='Cards'
  controls.append(when(buttons('Columns',handoff ? 'cardColumns' : 'columns',(handoff ? [1,2] : [1,2,3,4]).map(n => [String(n),n])),cards),
    buttons('Spacing','spacing',[['Tight','tight'],['Normal','normal'],['Open','open'],['Custom','custom']]),
    when(choose('Line height','leading'),() => s.spacing==='custom'),
    buttons('Color','color',[['Full','full'],['Light','light'],['Black and white','mono'],['Custom','custom']]),
    buttons('Paper','paper',[['Letter','letter'],['A4','a4']]),
    when(toggle('Keep patients together','together'),cards))
  const layout = panel('Page layout',['paper','orientation','columns','margins','flow','gap','patientGap','gutter','together',
    'spacing','leading',...handoff ? ['format','cardColumns','align','padding','borders','stripes'] : []])
  layout.append(choose('Orientation','orientation',[['portrait','Portrait'],['landscape','Landscape']]),
    choose('Margins','margins'),when(choose('Patient flow','flow'),cards),when(choose('Section gap (pt)','gap'),cards),
    when(choose('Patient gap (pt)','patientGap'),cards),when(choose('Column gap (pt)','gutter'),cards))
  if (handoff) layout.append(when(box('exportStack',choose('Alignment','align'),choose('Padding (pt)','padding'),
    toggle('Cell borders','borders'),toggle('Alternate row shading','stripes')),() => !cards()))
  const type = panel('Typography',['size','font','headingSize','labelSize','patientBold','sectionBold','summaryBold','dispoBold','flagsBold'])
  type.append(choose('Font','font'),when(box('exportStack',choose('Patient size (%)','headingSize'),choose('Label size (%)','labelSize'),
    ...['patient','section','summary','dispo','flags'].map(k => toggle('Bold '+k,k+'Bold'))),cards))
  const appearance = panel('Appearance',['color','headingStyle','sectionStyle','separator','ink','highlights',
    'patientColor','sectionColor','summaryColor','dispoColor','flagsColor'])
  appearance.append(when(box('exportStack',choose('Patient heading','headingStyle'),choose('Section label','sectionStyle'),choose('Separator','separator')),cards))
  if (!handoff) appearance.append(toggle('Keep text colors','ink'),toggle('Keep highlights','highlights'))
  for (const [k,label] of Object.entries({patient:'Patient heading',section:'Section label',summary:'Summary',dispo:'Dispo',flags:'Review flags'})) {
    const color = input(label+' background','color',v => set(k+'Color',v))
    sync(() => color.value = s[k+'Color'])
    appearance.append(when(box('exportField',element('span',label),color),() => s.color==='custom' && (cards() || k==='patient')))
  }
  const headers = panel('Headers & footers',['showTitle','showDate','showTime','showCount','repeat','numbers'],
    () => temporaryTitle.value = subtitle.value = '')
  headers.append(toggle('Document title','showTitle'),temporaryTitle,subtitle,toggle('Document date','showDate'),
    toggle('Export time','showTime'),toggle('Patient count','showCount'),toggle('Repeat header','repeat'),toggle('Page numbers','numbers'))
  if (!handoff) controls.append(action('Compare layouts',compareLayouts),compare)

  // Zoom affects only preview clones. The same measured originals go to the browser print dialog.
  let zoom = 'width', current = 0
  const pageNumber = element('span'), zoomLabel = element('span')
  function scale() {
    if (!preview.clientWidth) return
    for (const frame of preview.children) {
      const page = frame.firstChild
      const fit = Math.max(.05,(preview.clientWidth-54)/page.offsetWidth)
      const factor = zoom==='width' ? fit : zoom==='page' ? Math.min(fit,(preview.clientHeight-54)/page.offsetHeight) : zoom
      page.style.transform = 'scale('+factor+')'
      frame.style.width = Math.ceil(page.offsetWidth*factor)+28+'px'
      frame.style.height = Math.ceil(page.offsetHeight*factor)+28+'px'
      zoomLabel.textContent = Math.round(factor*100)+'%'
    }
    locate()
  }
  function locate() {
    const pages = [...preview.children]
    current = pages.findLastIndex(frame => frame.offsetTop<=preview.scrollTop+preview.clientHeight*.4)
    if (preview.scrollTop>0 && preview.scrollTop+preview.clientHeight>=preview.scrollHeight-1) current = pages.length-1
    current = Math.max(0,current)
    pageNumber.textContent = pages.length ? (current+1)+' / '+pages.length : ''
    before.disabled = !current
    after.disabled = current+1>=pages.length
  }
  preview.onscroll = locate
  function jump(step) {
    const page = preview.children[current+step]
    if (page) preview.scrollTop = page.offsetTop-12
  }
  function zoomBy(step) {
    zoom = Math.max(.25,Math.min(3,parseInt(zoomLabel.textContent || '100')/100+step))
    scale()
  }
  const before = action('‹',() => jump(-1)), after = action('›',() => jump(1))
  before.ariaLabel = 'Previous page'
  after.ariaLabel = 'Next page'
  const expand = action('Expand',() => {
    controls.hidden = !controls.hidden
    expand.textContent = controls.hidden ? 'Settings' : 'Expand'
    form.classList.toggle('expanded',controls.hidden)
  })
  const zoomOut = action('−',() => zoomBy(-.15)), zoomIn = action('+',() => zoomBy(.15))
  zoomOut.ariaLabel = 'Zoom out'
  zoomIn.ariaLabel = 'Zoom in'
  const toolbar = row(expand,before,pageNumber,after,zoomOut,zoomLabel,zoomIn,
    action('Fit width',() => { zoom = 'width'; scale() }),action('Fit page',() => { zoom = 'page'; scale() }))
  toolbar.classList.add('previewBar')
  const omissions = box('omittedList')
  omissions.hidden = true
  const review = action('Review exclusions',() => {
    omissions.hidden = !omissions.hidden
    review.ariaExpanded = String(!omissions.hidden)
  })
  const footer = box('exportFooter',row(reset,status,summary,review),actions)
  const form = box('exportForm',controls,box('exportCanvas',toolbar,notice,omissions,problem,privacy,preview),footer)
  document.head.append(paper)

  function clear() {
    cancelCopy()
    verify = clipboard = snapshot = null
    document.body.classList.remove(sheetClass)
    container.replaceChildren()
    preview.replaceChildren()
    paper.textContent = ''
    status.textContent = zoomLabel.textContent = ''
    copy.textContent = 'Copy'
    plain.textContent = 'Copy plain text'
    print.hidden = copy.hidden = plain.hidden = whole.hidden = privacy.hidden = true
    locate()
  }
  function showProblem(text) {
    problem.textContent = text
    problem.hidden = !text
  }
  function fail() {
    clear()
    showProblem('Some text did not fit this layout. Try smaller text or fewer columns, or print the full notes. Full notes include every patient and section.')
    whole.hidden = false
  }
  function valid() {
    try { return verify && verify() && snapshot===container.innerHTML }
    catch { return false }
  }
  function beforePrint() {
    if (verify && !valid()) fail()
  }
  function copyTo(textOnly) {
    if (!valid()) return fail()
    try {
      const data = clipboard()
      const ok = onCopy(preview,textOnly ? null : data.html,data.plain)
      copy.textContent = 'Copy'
      plain.textContent = 'Copy plain text'
      const button = textOnly ? plain : copy
      button.textContent = ok ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
    } catch { showProblem('The copied text could not be checked. Nothing was copied.') }
  }
  function metadata(note) {
    const excluded = rooms.flatMap((p,i) => chosen.has(i) ? [] : [patientName(p)+' · excluded'])
    const flags = []
    if (chosen.size!==rooms.length || s.showCount) flags.push(chosen.size+' of '+rooms.length+' patients')
    if (handoff) {
      if (s.warning==='Off') flags.push('Review warnings off')
      if (!s.fields.includes('items')) flags.push('No open items shown')
      else if (s.types.length<3 || !s.general) flags.push('Filtered items')
      const omitted = keys.filter(k => !s.fields.includes(k))
      if (omitted.length) excluded.push('Fields omitted · '+omitted.map(k => fields[k]).join(', '))
      if (s.types.length<3) excluded.push('Items omitted · '+Object.keys(categories).filter(k => !s.types.includes(k)).map(k => categories[k]).join(', '))
      if (!s.general) excluded.push('General items excluded')
    } else {
      if (!s.above) { flags.push('Preamble off'); excluded.push('Text above the first patient excluded') }
      if (!s.links) { flags.push('Links off'); excluded.push('Linked room labels excluded') }
      if (s.sections.length<bands.length || overrides.size) flags.push('Selected sections')
      for (const i of chosen) {
        const p = note.patients[i]
        if (p.omitted.length) excluded.push(patientName(p)+' · omitted '+p.omitted.map(k => sectionNames[k]).join(', '))
        if (p.empty) excluded.push(patientName(p)+' · no matching content')
      }
    }
    omissions.replaceChildren(...excluded.map(t => element('div',t)))
    review.hidden = !excluded.length
    if (!excluded.length) omissions.hidden = true
    review.ariaExpanded = String(!omissions.hidden)
    summary.textContent = [chosen.size+' of '+rooms.length+' patients',...flags.filter(x => !x.endsWith('patients'))].join(' · ')
    const heading = s.showTitle ? temporaryTitle.value.trim() || title : ''
    return {title:[heading,subtitle.value.trim(),handoff && 'Handoff',s.showDate && !heading.includes(date) && date,s.showTime && time]
      .filter(Boolean).join(' · '),notice:flags.join(' · ')}
  }
  // Drawing cleaned blocks is independent of pagination. Reuse them when only layout changes.
  let sourceKey, cachedNote
  function pdfNote() {
    const key = JSON.stringify([s.sections,[...overrides],s.above,s.links,s.sectionStyle,s.empty,s.emphasize])
    if (sourceKey!==key) {
      cachedNote = readNote(doc,s,overrides)
      sourceKey = key
    }
    return cachedNote
  }
  // Only preview clones carry navigation. Keep the measured pages and clipboard clean.
  function linkPatients() {
    function link(target,index) {
      const room = rooms[index]
      const button = action(target.textContent,() => onPatient(room.pos),'openHandoffNote')
      button.title = 'Open '+patientName(room)
      target.replaceChildren(button)
    }
    for (const tr of preview.querySelectorAll('tr[data-entry]')) {
      link(tr.cells[1].firstElementChild,Number(tr.dataset.entry))
      if (tr.querySelector('small')) tr.classList.add('hasReview')
    }
    for (const heading of preview.querySelectorAll('.patientName[data-note]')) link(heading,Number(heading.dataset.note))
  }
  function refresh() {
    const top = preview.scrollTop, left = preview.scrollLeft
    syncs.forEach(f => f())
    clear()
    compare.replaceChildren()
    showProblem('')
    const selected = new Set(order.filter(i => chosen.has(i)))
    try {
      const note = handoff ? null : pdfNote()
      const meta = metadata(note)
      if (rooms.length && !chosen.size) return showProblem('Choose at least one patient. Browser print will otherwise include all notes.')
      paper.textContent = '@page{size:'+s.paper+' '+s.orientation+';margin:'+margin(s)+'in}'
      document.body.classList.add(sheetClass)
      if (handoff) {
        const result = handoffPages(container,meta,s,rooms,selected,general)
        if (!result) { clear(); return showProblem('There is nothing to print yet.') }
        verify = result.verify
        clipboard = result.clipboard
      } else {
        if (!rooms.length && !note.general.blocks.length) { clear(); return showProblem('There is nothing to print yet.') }
        layOut(container,note,meta,s,selected)
        verify = () => complete(container,note,selected)
      }
      if (!verify()) return fail()
      snapshot = container.innerHTML
      // Local hints only, on the pages as drawn. Never record matches or claim that an export is de-identified.
      const kinds = privacyKinds(container.textContent)
      privacy.hidden = !kinds.length
      privacy.textContent = kinds.length ? 'Check for possible identifying information before printing or copying ('+kinds.join(', ')+').' : ''
      status.textContent = countOf(container.children.length,'page')
      print.hidden = false
      if (handoff) copy.hidden = plain.hidden = false
      for (const page of container.children) preview.append(box('previewPage',page.cloneNode(true)))
      if (handoff) linkPatients()
      scale()
      preview.scrollTop = top
      preview.scrollLeft = left
      locate()
    } catch { fail() }
  }
  function compareLayouts() {
    compare.replaceChildren()
    if (!valid()) return
    const test = box('measureLayouts')
    form.append(test)
    const selected = new Set(order.filter(i => chosen.has(i)))
    const meta = metadata(pdfNote())
    for (const p of builtins.slice(0,5)) {
      const settings = {...p.settings,sections:s.sections,above:s.above,links:s.links,empty:s.empty,emphasize:s.emphasize}
      let label = 'Does not fit'
      try {
        const note = settings.sectionStyle===s.sectionStyle ? pdfNote() : readNote(doc,settings,overrides)
        const count = layOut(test,note,meta,settings,selected)
        if (complete(test,note,selected)) label = countOf(count,'page')
      } catch { /* This layout cannot fit the chosen content. */ }
      compare.append(row(element('span',p.name),element('strong',label)))
    }
    test.remove()
  }
  const resizePreview = new ResizeObserver(scale)
  resizePreview.observe(preview)
  window.addEventListener('beforeprint',beforePrint)
  return {element:form,update:refresh,stop() {
    window.removeEventListener('beforeprint',beforePrint)
    resizePreview.disconnect()
    clear()
    paper.remove()
  }}
}
