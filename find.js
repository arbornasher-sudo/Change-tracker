import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { roomRanges, roundPosition, unfoldAt } from './rounding.js'

// Textblock offsets correspond to editor positions, even across inline marks.
// Keep breaks a single character and never join different paragraphs or cells.
export function matches(doc,query,sensitive=false,room=null,firstOnly=false) {
  const hits = []
  if (!query) return hits
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),sensitive ? 'gu' : 'giu')
  const scope = room===null ? {pos:0,to:doc.content.size} : roomRanges(doc).find(row => row.pos===room)
  if (!scope) return hits
  doc.nodesBetween(scope.pos,scope.to,(node,pos) => {
    if (firstOnly && hits.length) return false
    if (!node.isTextblock) return
    const text = node.textBetween(0,node.content.size,'','\n')
    for (const match of text.matchAll(pattern)) {
      const from = pos+1+match.index
      hits.push({from,to:from+match[0].length})
      if (firstOnly) break
    }
    return false
  })
  return hits
}

// A view-only extension. The query and results never enter document content,
// clipboard slices or history. The active patient is always the search boundary.
export function noteFinder(getEditor) {
  const bar = document.querySelector('#findBar'), toggle = document.querySelector('#findNote')
  const input = bar.querySelector('input'), status = bar.querySelector('output')
  const [matchCase,previous,next,select,close] = bar.querySelectorAll('button')
  const anchorKey = new PluginKey('findAnchor')
  let cache, at = 0, painted
  function results(state) {
    const room = roundPosition(state), doc = state.doc, query = input.value
    const sensitive = matchCase.ariaPressed==='true'
    if (doc!==cache?.doc || room!==cache.room || query!==cache.query || sensitive!==cache.sensitive) {
      const hits = matches(doc,query,sensitive,room)
      const anchor = cache && cache.room===room && cache.query===query ? anchorKey.getState(state) : undefined
      at = anchor===undefined ? 0 : Math.max(0,hits.findIndex(hit => hit.from>=anchor))
      cache = {doc,room,query,sensitive,hits}
      painted = null
    }
    return cache.hits
  }
  function decorations(state) {
    if (bar.hidden) return null
    const hits = results(state)
    if (!painted) {
      // Bound DOM work for a common letter in a long roster. All hits remain navigable.
      const first = Math.max(0,at-200), last = Math.min(at+201,hits.length)
      painted = DecorationSet.create(state.doc,hits.slice(first,last).map(({from,to},i) =>
        Decoration.inline(from,to,{class:i+first===at ? 'findHit currentHit' : 'findHit'})))
    }
    return painted
  }
  const extension = Extension.create({
    name:'findInNote',
    addProseMirrorPlugins() {
      return [new Plugin({
        key:anchorKey,
        state:{
          init:() => undefined,
          apply(tr,prev) {
            if (bar.hidden) return
            const pos = cache?.doc===tr.before ? cache.hits[at]?.from : prev
            return pos===undefined ? undefined : tr.mapping.map(pos)
          },
        },
        props:{decorations},
      })]
    },
  })
  function sync(state) {
    if (bar.hidden) return
    const hits = results(state)
    input.placeholder = cache.room===null ? 'Find in note' : 'Find in this patient'
    const summary = !input.value ? '' : hits.length ? (at+1)+' of '+hits.length : 'No matches'
    if (status.textContent!==summary) status.textContent = summary
    previous.disabled = next.disabled = hits.length<2
    select.disabled = !hits.length || !getEditor().isEditable
  }
  function refresh(step=0) {
    const {view} = getEditor(), hits = results(view.state)
    if (hits.length) {
      at = (at+step+hits.length)%hits.length
      unfoldAt(getEditor(),hits[at].from)
    }
    painted = null
    view.dispatch(view.state.tr.setMeta('addToHistory',false))
    view.dom.querySelector('.currentHit')?.scrollIntoView({block:'center'})
  }
  function hide(focus=false) {
    if (bar.hidden) return
    bar.hidden = true
    toggle.setAttribute('aria-expanded','false')
    input.value = status.textContent = ''
    cache = painted = null
    matchCase.ariaPressed = 'false'
    const {view} = getEditor()
    view.dispatch(view.state.tr.setMeta('addToHistory',false))
    if (focus) toggle.focus({preventScroll:true})
  }
  function open() {
    const {state} = getEditor(), {from,to} = state.selection
    if (to>from && to-from<=256 && state.selection.$from.sameParent(state.selection.$to)) {
      input.value = state.doc.textBetween(from,to,'','\n')
    }
    document.querySelector('#results').hidden = true
    bar.hidden = false
    toggle.setAttribute('aria-expanded','true')
    input.focus()
    input.select()
    refresh()
  }
  toggle.onclick = () => bar.hidden ? open() : hide(true)
  input.oninput = () => refresh()
  input.onkeydown = event => {
    if (event.key!=='Enter' || event.isComposing) return
    event.preventDefault()
    refresh(event.shiftKey ? -1 : 1)
  }
  matchCase.onclick = () => {
    matchCase.ariaPressed = String(matchCase.ariaPressed!=='true')
    refresh()
  }
  previous.onclick = () => refresh(-1)
  next.onclick = () => refresh(1)
  close.onclick = () => hide(true)
  select.onclick = () => {
    const editor = getEditor(), hit = results(editor.state)[at]
    if (!hit || !editor.isEditable) return
    hide()
    editor.commands.setTextSelection(hit)
    editor.view.focus()
  }
  return {extension,open,hide,sync}
}
