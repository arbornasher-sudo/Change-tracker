import { Fragment } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { getHTMLFromFragment } from '@tiptap/core'
import { makeDoc } from './samples.js'
import { roomRanges, roundPosition } from './rounding.js'

// A snippet is a plain Personal note with a recognizable title. It gets
// existing history, backup, conflict handling and Trash without a second store.
const prefix = 'Snippet · '
function snippetText(doc) {
  if (doc.children.some(node => node.type.name!=='paragraph' || node.attrs.band)) return
  return doc.children.map(node => node.textBetween(0,node.content.size,'','\n')).join('\n')
}

// Only insert inline text and hard breaks. Never interpret a template as
// markup or a new roster, or carry an annotation, timestamp or patient ID.
function inlineText(schema,text) {
  const nodes = []
  text.split('\n').forEach((line,i) => {
    if (i) nodes.push(schema.nodes.hardBreak.create())
    if (line) nodes.push(schema.text(line))
  })
  return Fragment.fromArray(nodes)
}

export function insertSnippet({editor,current,docs,libraryEntries,parseNote,openDialog,notify,commitReview,add}) {
  const {doc,selection,schema} = editor.state
  const {from,$from} = selection
  const room = roomRanges(doc).find(r => from>r.pos && from<r.to)
  const visible = roundPosition(editor.state)
  if (!(selection instanceof TextSelection) || !selection.empty || $from.parent.type.name!=='paragraph' ||
      (visible!==null && room?.pos!==visible)) {
    return notify('Place the cursor in a paragraph before inserting a snippet.')
  }

  const form = document.querySelector('#snippetForm').content.firstElementChild.cloneNode(true)
  const picker = form.querySelector('select'), field = form.querySelector('textarea')
  const name = form.querySelector('input'), insert = form.querySelector('button')
  const section = room?.sections.findLast(s => s.pos<=from)
  const target = room ? ['Bed '+room.bed,room.issue,section?.name].filter(Boolean).join(' · ') :
    (current.versions[0].title.trim() || 'Untitled document')
  form.querySelector('blockquote').textContent = 'Insert into '+target
  const notes = docs.filter(d => !d.trashed && d.folder==='Personal' && !d.rounds &&
    d.versions[0].title.startsWith(prefix))
  const choices = ['']
  for (const note of notes) {
    const {title,html} = note.versions[0]
    const text = snippetText(parseNote(html))
    if (!text?.trim()) continue
    picker.add(new Option(title.slice(prefix.length),String(choices.length)))
    choices.push(text)
  }
  // Snippets with fill-in fields need the library's own prompt before insertion.
  try {
    for (const {kind,name,text} of libraryEntries()) {
      if (kind!=='snippet' || text.includes('{{')) continue
      picker.add(new Option('Library · '+name,String(choices.length)))
      choices.push(text)
    }
  } catch { /* A damaged library must not block Personal snippets. */ }
  picker.parentElement.hidden = choices.length===1
  let selected = 0
  function update() {
    const title = prefix+name.value.trim()
    name.setCustomValidity(notes.some(d => d.versions[0].title.toLowerCase()===title.toLowerCase())
      ? 'Choose a different name. This snippet already exists.' : '')
    insert.disabled = !field.value.trim()
    insert.textContent = name.value.trim() ? 'Insert and save snippet' : 'Insert text'
  }
  picker.onchange = () => {
    if (field.value!==choices[selected] && field.value && !confirm('Replace the draft in this window?')) {
      picker.selectedIndex = selected
      return
    }
    selected = picker.selectedIndex
    field.value = choices[selected]
    name.value = ''
    update()
    field.focus()
  }
  form.oninput = update
  form.onsubmit = event => {
    event.preventDefault()
    if (!field.value.trim()) return
    if (editor.isDestroyed || editor.state.doc!==doc || roundPosition(editor.state)!==visible) {
      form.querySelector('[role=alert]').textContent = 'The note changed. Copy this draft and reopen the note.'
      return
    }
    const content = inlineText(schema,field.value)
    const tr = editor.state.tr.replaceWith(from,from,content)
    tr.setSelection(TextSelection.create(tr.doc,from+content.size))
    commitReview(tr.scrollIntoView())
    if (name.value.trim()) {
      const block = schema.nodes.paragraph.create(null,content)
      const saved = makeDoc('Personal',prefix+name.value.trim(),getHTMLFromFragment(Fragment.from(block),schema))
      saved.roomsScanned = true
      add(saved)
    }
    editor.view.focus()
  }
  openDialog('Insert snippet',form)
  update()
  if (choices.length===1) field.focus()
  else picker.focus()
}
