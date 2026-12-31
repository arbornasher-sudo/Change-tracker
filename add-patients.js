import { element, action } from './condensed-view.js'
import { countOf } from './compare-view.js'
import { sections } from './samples.js'

const sectionName = band => band==='dispo' ? 'Dispo' : band==='flags' ? 'Review flags' : sections[band]

// Settle possible patients before anything is added. Every entry can be corrected here.
// `listed` holds the beds already in the note. onAdd(answers) gets one answer for each entry.
export function checkPatients({check:{notes,before},listed,onAdd,submitText,asText}) {
  const form = element('form','','updateForm checkForm')
  form.append(element('small','Some lines may or may not start a patient. Check the marked entries. Use de-identified information only.'))
  if (before.length) form.append(element('small','Kept above the list: '+before.map(line => line.text).join(' / ')))
  const submit = element('button','','primary')
  const rows = notes.map((note,i) => {
    const row = element('div','','addRow'), fields = element('div','','addFields')
    const bed = element('input',''), issue = element('input',''), repeat = element('small','','attention')
    for (const [input,name,limit,value] of [[bed,'Bed',16,note.bed],[issue,'Patient / primary issue',300,note.issue]]) {
      const label = element('label',name)
      input.maxLength = Math.max(limit,value.length)
      input.value = value
      input.oninput = update
      input.autocomplete = 'off'
      input.spellcheck = false
      label.append(input)
      fields.append(label)
    }
    bed.required = true
    bed.pattern = String.raw`\S+`
    bed.title = 'Use a single bed code without spaces'
    const found = [...new Set(note.body.flatMap(line => line.label ? [sectionName(line.label.band)] : []))]
    const summary = element('small',found.length ? 'Sections: '+found.join(', ') : note.body.length ? countOf(note.body.length,'line')+' of text' : 'Blank note')
    let keep
    if (note.reason) {
      row.classList.add('unsure')
      const label = element('label','What is “'+note.line.text+'”?')
      keep = element('select')
      keep.ariaLabel = label.textContent
      keep.add(new Option('A new patient',''))
      keep.add(new Option('','keep'))
      keep.onchange = update
      label.append(element('small',note.reason),keep)
      row.append(label)
    }
    row.append(fields,summary,repeat)
    form.append(row)
    return {note,i,bed,issue,fields,summary,repeat,keep}
  })
  const kept = row => row.keep?.value==='keep'
  function update() {
    const active = rows.filter(row => !kept(row)), code = row => row.bed.value.trim().toLowerCase()
    rows.forEach((row,i) => {
      const above = rows.slice(0,i).findLast(other => !kept(other)), off = kept(row)
      if (row.keep) row.keep.options[1].textContent = above ? 'Keep in the note for Bed '+(above.bed.value.trim() || '—') : 'Keep as text above the list'
      row.fields.hidden = row.summary.hidden = off
      row.bed.disabled = row.issue.disabled = off
      // Beds repeat in real lists, so this is information and not an error.
      const count = active.filter(other => code(other)===code(row)).length+listed.filter(bed => bed.toLowerCase()===code(row)).length
      row.repeat.textContent = off || !code(row) || count<2 ? '' :
        'Bed '+row.bed.value.trim()+' is listed more than once. Each entry stays a separate note.'
    })
    submit.textContent = submitText ?? 'Add '+countOf(active.length,'patient')
    submit.disabled = !active.length
  }
  update()
  const actions = element('div','','editActions')
  if (asText) {
    const plain = action('Paste as text',asText,'outlined')
    plain.type = 'button'
    actions.append(plain)
  }
  actions.append(submit)
  form.append(actions)
  form.onsubmit = event => {
    event.preventDefault()
    onAdd(rows.map(row => ({keep:kept(row),bed:row.bed.value.trim(),issue:row.issue.value.trim()})))
  }
  return form
}
