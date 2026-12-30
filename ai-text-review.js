import { compareValues, noteHtml, toPlain } from './ai-notes.js'
import { element, action } from './condensed-view.js'

const listed = new Intl.ListFormat('en')
// Lines of plain text as paragraphs. It is only ever added as text.
export const textHtml = text => noteHtml([{key:'ONE-LINER',text}]).outerHTML

// New text written from one patient's note. Nothing changes until it is inserted, and then nothing is replaced.
// `places` names the sections of this patient's note. onInsert(place,text) returns true once inserted.
export function textCard({card,top,source,reply,places,onInsert,onCopy,cancelCopy,onEdit}) {
  const sent = element('div',source.outgoing,'aiNote'), draft = element('textarea'), checks = element('div','','aiCheck')
  const pair = element('div','','aiPair'), actions = element('div','','editActions'), error = element('p','','condensedProblem')
  card.replaceChildren(top)
  if (reply.flags.length) {
    const flags = element('div','','aiFlags'), items = element('ul')
    items.append(...reply.flags.map(flag => element('li',flag)))
    flags.append(element('strong','Points to check'),items)
    card.append(flags)
  }
  sent.tabIndex = 0
  sent.role = 'region'
  sent.ariaLabel = 'Text that was sent'
  draft.value = toPlain(reply.text).trim()
  draft.ariaLabel = 'Result'
  draft.rows = Math.min(18,Math.max(5,draft.value.split('\n').length+2))
  draft.spellcheck = false
  for (const [name,el] of [['Text that was sent',sent],['Result, which you can edit',draft]]) {
    const column = element('div')
    column.append(element('strong',name),el)
    pair.append(column)
  }
  error.role = 'alert'
  const copy = action('Copy',() => {
    copy.textContent = onCopy(sent,textHtml(draft.value.trim()),draft.value.trim()) ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
  })
  card.append(pair,checks,error,actions)
  let place, insert
  if (places.length) {
    const field = element('label','','aiField')
    place = element('select')
    place.ariaLabel = 'Insert into'
    place.add(new Option('Choose a section',''))
    places.forEach((name,i) => place.add(new Option(name,String(i))))
    place.onchange = draw
    field.append(element('span','Insert into'),place)
    insert = action('Insert',() => {
      if (!onInsert(Number(place.value),draft.value.trim())) return error.textContent = 'This note changed, so nothing was inserted. Copy the text, or run the skill again.'
      insert.textContent = 'Inserted'
      insert.disabled = place.disabled = draft.readOnly = true
    },'primary')
    actions.append(insert)
    card.insertBefore(field,error)
  }
  actions.append(copy)
  function draw() {
    cancelCopy()
    copy.textContent = 'Copy'
    const text = draft.value.trim()
    const {added,earlier} = compareValues(source.body,text,{changes:source.changes,repeats:() => false})
    // A new task or placeholder is not a value.
    const unknown = added.filter(key => !/^(?:\[|\*)/.test(key))
    checks.replaceChildren()
    if (unknown.length) checks.append(element('p','Not in the text that was sent: '+listed.format(unknown)+'.','attention'))
    if (earlier.length) checks.append(element('p','Only in removed text: '+listed.format(earlier)+'. Check that this reads as past, not current.','attention'))
    checks.append(element('p','Folio checks only that values here were in the note. It does not check the wording or values it left out.'))
    copy.disabled = !text
    if (insert) insert.disabled = !text || !place.value
    onEdit(text,unknown.length)
  }
  draft.oninput = draw
  draw()
}
