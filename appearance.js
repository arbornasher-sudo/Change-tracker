// Only fixed choices are accepted from browser storage. Display preferences never
// touch the document, the export settings or the contents of a backup.
const controls = {
  theme: ['Color theme', [['system','System'],['light','Light'],['dark','Dark']]],
  density: ['Page density', [['comfortable','Comfortable'],['compact','Compact']]],
  accent: ['Accent', [['forest','Forest'],['ocean','Ocean'],['plum','Plum'],['clay','Clay']]],
  face: ['Note font', [['system','System sans'],['serif','Serif'],['mono','Monospace']]],
  size: ['Text size', [['auto','Default'],...['14','16','18','20','22','24'].map(n=>[n,n+' px'])]],
  leading: ['Line spacing', [['auto','Default'],['tight','Tight'],['relaxed','Relaxed'],['double','Double']]],
  width: ['Page width', [['standard','Standard'],['narrow','Narrow'],['wide','Wide'],['full','Full width']]],
  labels: ['Section labels', [['caps','Uppercase'],['normal','As written'],['large','Large']]],
  bands: ['Section colors', [['color','By section'],['accent','Use accent'],['plain','Minimal']]],
}
export function setupAppearance({element,button,tabRow,openDialog,resizeTitle,resetIcon}) {
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)')
  const values = {}
  for (const [key,[,options]] of Object.entries(controls)) {
    let saved
    try { saved = localStorage.getItem('folio.'+key) } catch {}
    values[key] = options.find(([id])=>id===saved)?.[0] ?? options[0][0]
  }
  function apply() {
    root.classList.toggle('dark',values.theme==='dark' || (values.theme==='system' && system.matches))
    document.body.classList.toggle('compact',values.density==='compact')
    for (const key of ['accent','face','leading','width','bands','labels']) root.dataset[key] = values[key]
    if (values.size==='auto') root.style.removeProperty('--note-size')
    else root.style.setProperty('--note-size',values.size+'px')
    resizeTitle()
  }
  system.onchange = apply
  apply()

  return function appearance() {
    const panel = element('div','','appearancePanel')
    const note = element('small','Screen only. Printouts and downloads keep their own formatting.')
    note.role = 'status'
    function choose(key,value) {
      values[key] = value
      apply()
      try { localStorage.setItem('folio.'+key,value) }
      catch { note.textContent = 'Storage unavailable. Changes apply only to this session.' }
    }
    function draw() {
      panel.replaceChildren()
      for (const [key,[label,options]] of Object.entries(controls)) {
        const field = element('div','','appearanceField '+key)
        if (['theme','density','accent'].includes(key)) {
          const tabs = tabRow(options,values[key],value=>choose(key,value))
          tabs.role = 'group'
          tabs.ariaLabel = label
          if (key==='accent') options.forEach(([id],i)=>tabs.children[i].dataset.swatch=id)
          field.append(element('div',label),tabs)
        } else {
          const wrap = element('label',label)
          const select = element('select','')
          for (const [id,name] of options) select.add(new Option(name,id))
          select.value = values[key]
          select.onchange = ()=>choose(key,select.value)
          wrap.append(select)
          field.append(wrap)
        }
        panel.append(field)
      }
      const sample = element('div','','noteSample')
      sample.append(element('strong','Note preview'),element('p','Morning rounds are complete. The team will meet again this afternoon.'))
      panel.append(sample)
    }
    draw()
    const reset = button('Reset appearance',resetIcon,()=>{
      for (const [key,[,options]] of Object.entries(controls)) choose(key,options[0][0])
      draw()
    })
    openDialog('Appearance',panel,note,reset)
  }
}
