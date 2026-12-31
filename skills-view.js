import { Plus, Pencil, Copy, Trash2, Upload, ArrowLeft, Sparkles } from 'lucide'
import { loadSkills, saveSkills, parseSkillFile, skillLimit, skillResults } from './skills.js'
import { tasks } from './ai-service.js'
import { element } from './condensed-view.js'

const about = {text:'For a handoff blurb, a family update or a to-do list. You check it, then copy it or insert it into a section.',
  sections:'For rewriting a note in your style. You compare each section with the original before replacing anything.'}
const example = 'For example: Write a 3 line handoff for the night team. Start with the diagnosis and day. End with what to watch for and what to do.'

// The Skills tab of Templates & snippets. `run(id)` is missing while no rounding note is open.
export function setupSkills({button,openDialog,tabs}) {
  function view(run) {
    const {skills,failed} = loadSkills(), list = element('div','','libraryList')
    const note = element('p','','skillNote')
    note.id = 'skillNote'
    note.role = failed ? 'alert' : 'status'
    if (failed) note.textContent = 'The saved skills could not be read in this browser. They were left as they are.'
    for (const skill of skills) {
      const row = element('div','','libraryRow'), use = button(skill.name,Sparkles,() => run('skill:'+skill.id))
      use.disabled = !run
      use.append(element('small',skillResults[skill.result]+' · '+skill.instructions))
      row.append(use,
        button('Edit '+skill.name,Pencil,() => form(run,skill,'Edit'),true),
        button('Duplicate '+skill.name,Copy,() => form(run,{...skill,name:skill.name.slice(0,73)+' (copy)'},'Duplicate'),true),
        button('Delete '+skill.name,Trash2,() => {
          if (!confirm('Delete this skill? Notes stay unchanged.')) return
          try {
            saveSkills(loadSkills().skills.filter(({id}) => id!==skill.id))
            view(run)
          } catch { note.textContent = 'Could not update the skills in this browser.' }
        },true))
      list.append(row)
    }
    if (!skills.length && !failed) list.append(element('p','A skill is a set of instructions you write once and run on any patient’s note, using your own AI key.'))
    const picker = element('input')
    picker.type = 'file'
    picker.accept = '.md,.txt,text/plain,text/markdown'
    picker.hidden = true
    picker.ariaLabel = 'Skill file'
    picker.onchange = async () => {
      const [file] = picker.files
      if (!file) return
      picker.value = ''
      try {
        if (file.size>500000) throw new Error('This file is too large to be a set of instructions.')
        form(run,{...parseSkillFile(await file.text(),file.name),result:'text'},'Import')
      } catch (error) { note.textContent = error.message }
    }
    const add = button('New skill',Plus,() => form(run,{name:'',instructions:'',result:'text'},'New'))
    const load = button('Import a skill file',Upload,() => picker.click())
    add.disabled = load.disabled = failed
    openDialog('Templates & snippets',tabs('skill'),list,
      ...run || !skills.length ? [] : [element('small','Open a rounding note to use a skill.')],note,add,load,picker)
  }
  function form(run,skill,action) {
    const box = element('form','','libraryForm skillForm'), name = element('input'), text = element('textarea')
    const choices = element('fieldset'), size = element('small'), error = element('p')
    name.ariaLabel = name.placeholder = 'Name'
    name.required = true
    name.maxLength = 80
    name.value = skill.name
    text.ariaLabel = 'Instructions'
    text.placeholder = example
    text.rows = 10
    text.required = true
    text.value = skill.instructions
    choices.append(element('legend','Result'))
    for (const [id,label] of Object.entries(skillResults)) {
      const row = element('label'), input = element('input')
      input.type = 'radio'
      input.name = 'result'
      input.value = id
      input.checked = id===skill.result
      row.append(input,label)
      choices.append(row,element('small',about[id]))
    }
    error.role = 'alert'
    // No maxLength here: the browser would cut a long paste without saying so.
    const spell = count => count.toLocaleString('en-US')+' characters'
    text.oninput = () => {
      size.textContent = text.value.length.toLocaleString('en-US')+' of '+spell(skillLimit)
      error.textContent = ''
    }
    name.oninput = () => error.textContent = ''
    text.oninput()
    box.append(name)
    if (skill.warnings?.length) {
      const warnings = element('div','','skillWarnings')
      warnings.append(...skill.warnings.map(text => element('p',text)))
      box.append(warnings)
    }
    box.append(choices,text,size,
      element('small','Do not put patient information in a skill. It is sent with every request and included in backups.'),error,
      element('button','Save skill','primary'))
    box.onsubmit = event => {
      event.preventDefault()
      error.textContent = ''
      if (!name.value.trim()) return name.focus()
      if (!text.value.trim()) return text.focus()
      if (text.value.length>skillLimit) return error.textContent = 'Shorten the instructions to '+spell(skillLimit)+'.'
      const {skills,failed} = loadSkills(), editing = action==='Edit'
      const at = editing ? skills.findIndex(({id,updated}) => id===skill.id && updated===skill.updated) : skills.length
      if (failed || at<0) return error.textContent = 'This skill changed elsewhere. Go back to skills before editing it.'
      const same = other => other.name.toLowerCase()===name.value.trim().toLowerCase()
      if (Object.values(tasks).some(same) || skills.some((other,i) => i!==at && same(other))) return error.textContent = 'Choose a different name.'
      skills[at] = {id:editing ? skill.id : crypto.randomUUID(),name:name.value.trim(),instructions:text.value,
        result:choices.querySelector(':checked').value,updated:Date.now()}
      try { saveSkills(skills) }
      catch { return error.textContent = 'Could not save in this browser. Check available storage.' }
      view(run)
    }
    openDialog(action+' skill',box,button('Back to skills',ArrowLeft,() => view(run)))
    name.focus()
  }
  return view
}
