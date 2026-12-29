import { readFormatted, faithful, clean } from './formatted.js'
import { toHtml, toClip, toPage, toRtf, toDocx, toText } from './formatted-files.js'
import { element, action, checkbox, patientChoice } from './condensed-view.js'

const files = [
  ['Word (.docx)','.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',toDocx],
  ['Rich text (.rtf)','.rtf','application/rtf',toRtf],
  ['Web page (.html)','.html','text/html',toPage],
]
// onCopy(source,html,text) returns true once the text is on the clipboard.
export function formattedForm({doc,title,onCopy,onFile}) {
  const {general,patients} = readFormatted(doc), chosen = new Set(patients.keys())
  const form = element('div','','condensedForm'), controls = element('div','','condensedSettings')
  const problem = element('p','','condensedProblem'), preview = element('div','','condensedPreview formattedPreview')
  const buttons = element('div','','formattedActions'), syncs = []
  let above = !!general.blocks.length, blocks = []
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
    action(name,() => attempt(() => onFile(write(blocks,title),type,ending)))))

  controls.append(element('small','Section titles are in bold capitals. Text is joined into paragraphs, except Neuro. Check it before use.','formattedNote'))
  if (patients.length) {
    const {list,sync} = patientChoice(patients,chosen,update)
    syncs.push(sync)
    controls.append(list)
    if (above) {
      const row = checkbox('Text above the first patient',value => { above = value; update() })
      row.input.checked = true
      controls.append(row.label)
    }
  }
  controls.append(buttons,problem)
  form.append(controls,preview)

  function update() {
    syncs.forEach(sync => sync())
    copy.textContent = 'Copy formatted text'
    const entries = [...above ? [general] : [],...patients.filter((_,i) => chosen.has(i))]
    blocks = entries.flatMap(entry => entry.blocks)
    preview.replaceChildren(toHtml(blocks))
    if (!blocks.length) return show(patients.length ? 'Choose at least one patient.' : 'There is nothing to export yet.')
    show('')
    if (!entries.every(faithful)) attempt(() => { throw new Error('Text is missing') })
  }
  return {element:form,update}
}
