import { readFormatted, faithful, clean } from './formatted.js'
import { toHtml, toClip, toPage, toRtf, toDocx, toText } from './formatted-files.js'
import { element, action, checkbox, group, patientChoice } from './condensed-view.js'
import { privacyKinds } from './ai-agent.js'

const files = [
  ['Word (.docx)','.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',toDocx],
  ['Rich text (.rtf)','.rtf','application/rtf',toRtf],
  ['Web page (.html)','.html','text/html',toPage],
]
const briefName = 'Summary and interval history'
// onCopy(source,html,text) returns true once the text is on the clipboard.
export function formattedForm({doc,title,onCopy,onFile}) {
  const full = readFormatted(doc), short = readFormatted(doc,true), {general,patients} = full, chosen = new Set(patients.keys())
  const form = element('div','','condensedForm'), controls = element('div','','condensedSettings')
  const problem = element('p','','condensedProblem'), preview = element('div','','condensedPreview formattedPreview')
  const privacy = element('p','','privacyHint')
  const buttons = element('div','','formattedActions'), syncs = []
  let above = !!general.blocks.length, brief = false, blocks = []
  title = clean(title)
  problem.role = 'alert'
  preview.role = 'region'
  preview.ariaLabel = 'Preview'
  preview.tabIndex = 0

  function show(message) {
    problem.textContent = message
    problem.hidden = !message
    buttons.hidden = !!message
  }
  // An export with missing words must never leave Folio.
  function attempt(work) {
    try { work() }
    catch { show('Some text could not be exported exactly, so nothing was copied or downloaded. Use Print / Save as PDF instead.') }
  }
  const copy = action('Copy formatted text',() => attempt(() => {
    const html = toClip(blocks)
    copy.textContent = onCopy(preview,html,toText(blocks)) ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
  }),'primary')
  buttons.append(copy,...files.map(([name,ending,type,write]) =>
    action(name,() => attempt(() => {
      // A shorter export says so in its title and file name.
      const part = brief ? ' - '+briefName : ''
      onFile(write(blocks,title+part),type,part+ending)
    }))))

  controls.append(element('small','Section titles are in bold, underlined capitals. Text is joined into paragraphs, except Neuro. Check it before use.','formattedNote'),privacy)
  if (patients.length) {
    controls.append(group('Contents',...[['Full note',false],[briefName,true]].map(([name,value]) => {
      const el = action(name,() => { brief = value; update() })
      syncs.push(() => el.ariaPressed = String(brief===value))
      return el
    })))
    const {list,sync} = patientChoice(patients,chosen,update)
    syncs.push(sync)
    controls.append(list)
    if (above) {
      const row = checkbox('Text above the first patient',value => { above = value; update() })
      row.input.checked = true
      syncs.push(() => row.label.hidden = brief)
      controls.append(row.label)
    }
  }
  controls.append(buttons,problem)
  form.append(controls,preview)

  function update() {
    syncs.forEach(sync => sync())
    copy.textContent = 'Copy formatted text'
    const entries = [...above && !brief ? [general] : [],...(brief ? short : full).patients.filter((_,i) => chosen.has(i))]
    blocks = entries.flatMap(entry => entry.blocks)
    preview.replaceChildren(toHtml(blocks))
    if (!blocks.length) return show(patients.length ? 'Choose at least one patient.' : 'There is nothing to export yet.')
    show('')
    if (!entries.every(faithful)) attempt(() => { throw new Error('Text is missing') })
    // Local hints only, on what is about to leave. Never record matches or claim that an export is de-identified.
    const kinds = privacyKinds(toText(blocks))
    privacy.hidden = !kinds.length
    privacy.textContent = kinds.length ? 'Check for possible identifying information before copying or downloading ('+kinds.join(', ')+').' : ''
  }
  return {element:form,update}
}
