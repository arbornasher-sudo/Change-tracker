export function element(tag,text='',className='') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}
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
