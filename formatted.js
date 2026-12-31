import { sections } from './samples.js'
import { bandName, dispoLabel } from './compare.js'
import { noteParts, squeeze } from './condensed.js'
import { section } from './rounds-paste.js'

// The one section that keeps its own layout.
const asWritten = String(sections.indexOf('Neuro'))
// Characters that Word files cannot hold. They show nothing in the note either.
export const clean = text => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Surrogate}/gu,'')
const written = runs => runs.filter(run => !run.dropped).map(run => run.text).join('')

const pen = document.createElement('canvas').getContext('2d')
function rgb(color) {
  if (!color || !CSS.supports('color',color)) return
  pen.fillStyle = '#000000'
  pen.fillStyle = color
  const value = pen.fillStyle
  if (value[0]==='#') return [1,3,5].map(i => parseInt(value.slice(i,i+2),16))
  if (!value.startsWith('rgba(')) return
  const [r,g,b,alpha] = value.match(/[\d.]+/g).map(Number)
  if (alpha) return [r,g,b].map(part => Math.round(part*alpha+255*(1-alpha)))
}
const hex = parts => '#'+parts.map(part => part.toString(16).padStart(2,'0')).join('')
function contrast(...colors) {
  const [light,dark] = colors.map(parts => parts.map(part => part/255).map(part =>
    part<=.04045 ? part/12.92 : ((part+.055)/1.055)**2.4).reduce((sum,part,i) => sum+part*[.2126,.7152,.0722][i],0))
    .sort((a,b) => b-a)
  return (light+.05)/(dark+.05)
}
// Comments and edit times are marks too. Only the styles named here are read.
function styleOf(marks) {
  const style = {}
  for (const {type:{name},attrs} of marks) {
    if (['bold','italic','underline','strike','code'].includes(name)) style[name] = true
    if (name==='highlight') style.highlight = hex(rgb(attrs.color) || [255,240,153])
  }
  const paper = style.highlight ? rgb(style.highlight) : [255,255,255]
  const ink = rgb(marks.find(mark => mark.type.name==='textStyle')?.attrs.color)
  // White text chosen for a dark heading would vanish on the page.
  if (ink && contrast(ink,paper)>=1.8) style.color = hex(ink)
  if (style.highlight==='#ffffff') delete style.highlight
  return style
}

// Styled runs for each line of a text block. Without roomLabel, the names of linked rooms are left out.
export function linesOf(node,roomLabel) {
  const lines = [[]], linkOf = child => child?.marks.find(mark => mark.type.name==='roomLink')?.attrs.ref
  node.forEach((child,offset,i) => {
    if (child.type.name==='hardBreak') lines.push([])
    if (child.isText) clean(child.text).split('\n').forEach((text,n) => {
      if (n) lines.push([])
      if (text) lines.at(-1).push({...styleOf(child.marks),text})
    })
    const ref = linkOf(child)
    if (roomLabel && ref && ref!==linkOf(node.maybeChild(i+1))) lines.at(-1).push({text:' ['+roomLabel(ref)+']',added:true})
  })
  return lines
}
export function cut(runs,at) {
  const before = [], after = []
  for (const run of runs) {
    const {length} = run.text, here = Math.max(0,Math.min(at,length))
    if (here) before.push({...run,text:run.text.slice(0,here)})
    if (here<length) after.push({...run,text:run.text.slice(here)})
    at -= length
  }
  return [before,after]
}
const drop = runs => runs.map(run => ({...run,dropped:true}))
const embolden = runs => runs.map(run => ({...run,bold:true}))
const capitals = runs => runs.map(run => run.added ? run : {...run,text:run.text.toUpperCase()})
const titleOf = runs => ({type:'title',runs:runs.map(run => ({...run,bold:true,underline:true}))})
const trimmed = runs => {
  const text = written(runs), start = text.length-text.trimStart().length
  return cut(cut(runs,text.trimEnd().length)[0],start)[1]
}

// "Neuro: stable" gives the title NEURO and a first line. Anything else in the heading is the title.
function readTitle(node,band,roomLabel) {
  const runs = linesOf(node,roomLabel).flatMap((line,i) => i ? [{text:' ',added:true},...line] : line)
  const text = written(runs)
  if (!text.trim()) return {title:titleOf([{text:bandName(band).toUpperCase(),added:true}]),rest:[]}
  const mark = /\s*:(?=\s|$)\s*|\s+(?=[–—-]\s+)/.exec(text), split = mark?.index>0
  const [name,after] = cut(runs,split ? mark.index : text.length)
  const [gap,rest] = cut(after,split ? mark[0].length : 0)
  return {title:titleOf([...capitals(trimmed(name)),...drop(gap)]),rest:rest.length ? [rest] : []}
}
function readDispo(node,roomLabel) {
  const [first,...others] = linesOf(node,roomLabel), text = written(first), label = dispoLabel.exec(text)?.[0]
  if (!label) return {title:titleOf([{text:'DISPO',added:true}]),rest:[first,...others]}
  const [name,rest] = cut(first,label.length), word = /^\s*[a-z]+/i.exec(label)[0].length, [title,gap] = cut(name,word)
  return {title:titleOf([...capitals(trimmed(title)),...drop(gap)]),rest:[rest,...others]}
}

const isList = node => ['bulletList','orderedList','taskList'].includes(node.type.name)
function markerOf(list,item,i) {
  if (list.type.name==='taskList') return {text:item.attrs.checked ? '☑' : '☐',added:true,box:true}
  return {text:list.type.name==='orderedList' ? (list.attrs.start ?? 1)+i+'.' : '•',added:true}
}

// Every line, bullet and indent as it is in the note.
export function layout(nodes,roomLabel,{indent=0,marker,bold,cell,titles}={}) {
  return nodes.flatMap((node,n) => {
    // Only the first line of a list item carries its bullet.
    const mine = n ? undefined : marker, inside = {indent,marker:mine,bold,cell}
    if (titles && !indent && node.type.name==='heading' && node.attrs.level<3 && node.textContent.trim()) {
      const {title,rest} = readTitle(node,null,roomLabel)
      return [title,...rest.map(runs => ({type:'line',runs}))]
    }
    if (node.isTextblock) return linesOf(node,roomLabel).map((runs,i) =>
      ({type:'line',indent,marker:i ? undefined : mine,runs:bold || node.type.name==='heading' ? embolden(runs) : runs}))
    if (isList(node)) return node.children.flatMap((item,i) =>
      layout(item.children,roomLabel,{...inside,indent:indent+1,marker:markerOf(node,item,i)}))
    if (node.type.name==='table') {
      if (!cell && !indent) return [readTable(node,roomLabel)]
      // A table inside a list or another table becomes one line for each row.
      return node.children.map((row,i) => ({type:'line',indent,marker:i ? undefined : mine,runs:row.children.flatMap((td,k) => [
        ...k ? [{text:' | ',added:true}] : [],
        ...[...runsIn(layout(td.children,roomLabel,{cell:true}),true)]])}))
    }
    return layout(node.children,roomLabel,{...inside,indent:node.type.name==='blockquote' ? indent+1 : indent})
  })
}
function readTable(table,roomLabel) {
  const rows = table.children.map(() => []), taken = rows.map(() => [])
  table.forEach((row,offset,r) => {
    let column = 0
    row.forEach(cell => {
      while (taken[r][column]) column++
      let colspan = 1
      while (colspan<cell.attrs.colspan && !taken[r][column+colspan]) colspan++
      const rowspan = Math.min(cell.attrs.rowspan,rows.length-r)
      for (let below=0;below<rowspan;below++) {
        for (let i=0;i<colspan;i++) taken[below+r][column+i] = true
        rows[r+below].push(below ? {column,colspan,covered:true} : {column,colspan,rowspan,
          blocks:layout(cell.children,roomLabel,{cell:true,bold:cell.type.name==='tableHeader'})})
      }
      column += colspan
    })
  })
  const columns = Math.max(1,...taken.map(row => row.length))
  rows.forEach((row,r) => {
    for (let column=0;column<columns;column++) if (!taken[r][column]) row.push({column,colspan:1,rowspan:1,blocks:[]})
    row.sort((a,b) => a.column-b.column)
  })
  return {type:'table',columns,rows}
}

// One paragraph from separate lines and bullets, in the note's own words.
function prose(first,nodes,roomLabel) {
  const blocks = []
  let runs = [], depth = 0, bulleted = false
  const add = text => runs.push({text,added:true})
  function flush() {
    if (depth) add(')'.repeat(depth))
    if (runs.length) blocks.push({type:'line',runs})
    runs = []
    depth = 0
    bulleted = false
  }
  // The mark between what is written so far and the next line.
  function between(next,item) {
    const before = written(runs).trimEnd()
    if (!before || /\($/.test(before)) return ''
    const done = item ? /[.!?…;:,]$/ : /[.!?…;:,]["'”’)\]]*$/
    // A line ending in a dash or an operator goes on in the next one. "2+" and "5/5-" do not.
    const unfinished = /[–—&/<>=≤≥☐☑]$|(^|\s)[-+±~]$/
    if (done.test(before) || (!item && unfinished.test(before)) || /^[,.;:!?)\]]/.test(next)) return ' '
    return item ? '; ' : '. '
  }
  function say(line,{lead,item}={}) {
    // Spacing used to line up text has no place in a paragraph.
    let space = true
    line = line.map(run => {
      let text = run.text.replace(/\s+/g,' ')
      if (space) text = text.trimStart()
      if (text) space = text.endsWith(' ')
      return {...run,text}
    }).filter(run => run.text)
    line = trimmed(line)
    if (!line.length && !lead) return
    // A typed dash stays, since it can also mean minus or "negative for".
    const typed = /^[•·▪◦‣–—*-]\s+(?=\S)/.exec(written(line))?.[0]
    if (typed && /[•·▪◦‣]/.test(typed)) {
      const [bullet,rest] = cut(line,typed.length)
      line = [...drop(bullet),...rest]
    }
    const joint = between((lead ? lead.text : '')+written(line),item || (typed && bulleted))
    if (joint) add(joint)
    if (lead) runs.push({...lead,text:lead.text+(line.length ? ' ' : '')})
    runs.push(...line)
    bulleted = !!typed
  }
  function list(node,nested) {
    const inside = nested && runs.length
    if (inside) {
      add(' (')
      depth++
    }
    node.forEach((item,offset,i) => {
      let lead = markerOf(node,item,i)
      if (lead.text==='•') lead = undefined
      else if (!lead.box) lead.text = lead.text.replace('.',')')
      let begun = false, spoke = false
      item.forEach(child => {
        if (isList(child)) return list(child,spoke)
        if (!child.isTextblock) return walk([child])
        linesOf(child,roomLabel).forEach(line => {
          say(line,{lead:begun ? undefined : lead,item:!begun && i>0})
          begun = true
          spoke ||= !!written(line).trim()
        })
      })
    })
    if (inside && depth) {
      add(')')
      depth--
    }
    bulleted = false
  }
  function walk(nodes) {
    for (const node of nodes) {
      if (node.type.name==='table') {
        flush()
        blocks.push(readTable(node,roomLabel))
      } else if (node.type.name==='heading' && node.textContent.trim()) {
        flush()
        if (node.attrs.level<3) {
          const {title,rest} = readTitle(node,null,roomLabel)
          blocks.push(title)
          rest.forEach(line => say(line))
        } else blocks.push(...linesOf(node,roomLabel).map(line => ({type:'line',runs:embolden(line)})))
      } else if (node.isTextblock) linesOf(node,roomLabel).forEach(line => say(line))
      else if (isList(node)) list(node,false)
      else walk(node.children)
    }
  }
  first.forEach(line => say(line))
  walk(nodes)
  flush()
  return blocks
}

export function* runsIn(blocks,all=false) {
  for (const {type,rows,marker,runs} of blocks) {
    if (type==='table') {
      for (const row of rows) for (const cell of row) if (!cell.covered) yield* runsIn(cell.blocks,all)
      continue
    }
    if (marker) yield {...marker,text:marker.text+(all ? ' ' : '')}
    yield* runs
    // Blocks placed on one line still need a space between them.
    if (all) yield {text:' ',added:true}
  }
}
const look = ({text,...style}) => JSON.stringify(Object.entries(style).sort())
// Text typed at different times is stored in pieces. Join those that look the same.
function join(blocks) {
  for (const block of blocks) {
    if (block.type==='table') block.rows.flat().forEach(cell => { if (!cell.covered) join(cell.blocks) })
    else block.runs = block.runs.reduce((done,run) => {
      const last = done.at(-1)
      if (last && look(last)===look(run)) last.text += run.text
      else done.push({...run})
      return done
    },[])
  }
  return blocks
}

function readHeading(node,{bed},roomLabel) {
  const runs = trimmed(linesOf(node,roomLabel).flatMap((line,i) => i ? [{text:' ',added:true},...line] : line))
  const text = written(runs), at = text.indexOf(bed)
  if (at<0 || !/^\s+[^\s:|–—·-]/.test(text.slice(at+bed.length))) return embolden(runs)
  const [before,after] = cut(runs,at+bed.length)
  return embolden([...before,{text:' ·',added:true},...after])
}
const interval = String(sections.indexOf('Interval history'))
// The summary and interval history. A heading typed by hand has no band, so its text would otherwise count as theirs.
const brief = parts => parts.filter(({band}) => !band || band===interval).map(part => {
  let wanted = true
  return {...part,nodes:part.nodes.filter(node => {
    if (node.type.name==='heading' && node.attrs.level<3 && node.textContent.trim()) {
      wanted = section(node.textContent)?.band===interval
    }
    return wanted
  })}
})
// The note as plain blocks of styled text, ready for any format. short keeps only the summary and interval history.
export function readFormatted(doc,short) {
  const {groups,roomLabel} = noteParts(doc,short ? brief : undefined)
  const [general,...patients] = groups.map(({node,room,parts,nothing,source,boxes}) => {
    const blocks = node ? [{type:'patient',runs:readHeading(node,room,roomLabel)}] : []
    for (const {band,name,nodes,filled,bare} of parts) {
      if (bare || (!band && !filled.length)) continue
      let first = [], body = nodes
      if (band==='dispo' || name) {
        const {title,rest} = band==='dispo' ? readDispo(nodes[0],roomLabel) : readTitle(name,band,roomLabel)
        if (band==='dispo') body = nodes.slice(1)
        blocks.push(title)
        first = rest
      }
      if (node && band!==asWritten) blocks.push(...prose(first,body,roomLabel))
      else {
        // Blank lines around the text are not part of it.
        const last = body.lastIndexOf(filled.at(-1))
        blocks.push(...first.map(runs => ({type:'line',runs})),
          ...layout(body.slice(Math.max(0,body.findIndex(n => filled.includes(n))),last+1),roomLabel,{titles:!!node}))
      }
    }
    if (node && nothing.length) blocks.push({type:'line',runs:[{text:'Nothing written: '+nothing.join(', '),italic:true,added:true}]})
    return {bed:room?.bed,label:room?.issue || 'Untitled patient',blocks:join(blocks),source:clean(source),boxes}
  })
  return {general,patients}
}
// True when the blocks hold every word and checkbox of the note, in order.
export function faithful({blocks,source,boxes}) {
  const runs = [...runsIn(blocks)], own = runs.filter(run => !run.added).map(run => run.text).join('')
  return squeeze(own).toUpperCase()===source.toUpperCase() && runs.filter(run => run.box).map(run => run.text.trim()).join('')===boxes
}
