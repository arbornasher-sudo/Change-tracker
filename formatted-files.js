import { runsIn } from './formatted.js'
import { squeeze } from './condensed.js'

// Each writer reads its own output back, so a missing word stops the export.
const textIn = blocks => squeeze([...runsIn(blocks)].filter(run => !run.dropped).map(run => run.text).join(''))
function check(blocks,title,found) {
  if (squeeze(found)!==squeeze(title)+textIn(blocks)) throw new Error('Text is missing')
}
const shown = runs => runs.filter(run => !run.dropped && run.text)
const twips = 360

function wrap(tag,child,css='') {
  const el = document.createElement(tag)
  if (css) el.style.cssText = css
  el.append(child)
  return el
}
function htmlRun({text,bold,italic,underline,strike,code,color,highlight}) {
  // Outside the editor, browsers fold repeated spaces and tabs into one.
  let node = new Text(text.replace(/\t/g,'    ').replace(/ {2,}/g,spaces => '\u00a0'.repeat(spaces.length-1)+' '))
  if (color || highlight || code) node = wrap('span',node,(color ? `color:${color};` : '')+
    (highlight ? `background-color:${highlight};` : '')+(code ? 'font-family:Courier New,monospace' : ''))
  for (const [on,tag] of [[strike,'s'],[underline,'u'],[italic,'i'],[bold,'b']]) if (on) node = wrap(tag,node)
  return node
}
export function toHtml(blocks) {
  const out = document.createDocumentFragment()
  const margins = {patient:'18px 0 4px',title:'10px 0 0',line:'0 0 3px'}
  for (const {type,runs,indent,marker,columns,rows} of blocks) {
    if (type==='table') {
      const table = wrap('table','','border-collapse:collapse;margin:4px 0 8px'), body = table.createTBody()
      for (const cells of rows) {
        const row = body.insertRow()
        for (const {covered,colspan,rowspan,blocks:inside} of cells) {
          if (covered) continue
          const cell = row.insertCell()
          if (colspan>1) cell.colSpan = colspan
          if (rowspan>1) cell.rowSpan = rowspan
          cell.style.cssText = 'border:1px solid #999999;padding:3px 7px;text-align:left;vertical-align:top'
          cell.append(toHtml(inside))
        }
      }
      out.append(table)
      continue
    }
    const line = document.createElement('p')
    line.style.margin = margins[type]
    if (indent) line.style.marginLeft = indent*24+'px'
    if (marker) {
      line.style.textIndent = '-18px'
      line.append(marker.text+'\u00a0\u00a0')
    }
    line.append(...shown(runs).map(htmlRun))
    if (!line.textContent) line.append(document.createElement('br'))
    out.append(line)
  }
  return out
}
export function toClip(blocks) {
  const html = wrap('div',toHtml(blocks)).outerHTML
  check(blocks,'',new DOMParser().parseFromString(html,'text/html').body.textContent)
  return html
}
export function toPage(blocks,title) {
  const name = wrap('title',title).outerHTML, body = wrap('body',toHtml(blocks))
  body.prepend(wrap('h1',title))
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`+
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">${name}`+
    `<style>body{font:15px/1.45 Arial,sans-serif;color:#1f2d3d;max-width:760px;margin:32px auto;padding:0 20px;overflow-wrap:anywhere}h1{font-size:22px}</style></head>${body.outerHTML}</html>`
  check(blocks,title,new DOMParser().parseFromString(html,'text/html').body.textContent)
  return html
}

// Plain text for places that do not accept formatting.
export function toText(blocks) {
  return blocks.map(({type,runs,indent=0,marker,rows},i) => {
    if (type==='table') return rows.map(cells => cells.filter(cell => !cell.covered)
      .map(cell => toText(cell.blocks).replace(/\s*\n\s*/g,' ')).join(' | ')).join('\n')
    return (type!=='line' && i && !(type==='title' && blocks[i-1].type==='patient') ? '\n' : '')+
      '  '.repeat(Math.max(0,indent-1))+(marker ? marker.text+' ' : '')+shown(runs).map(run => run.text).join('')
  }).join('\n')
}

const pageWidth = 10080
const withTitle = (blocks,title) => [{type:'heading',runs:[{text:title,bold:true}]},...blocks]
// Point sizes doubled, space before and after in twentieths of a point.
const looks = {heading:[32,0,120],patient:[26,280,60],title:[22,160,0],line:[22,0,50]}

const rtfText = text => text.replace(/[\\{}]/g,'\\$&').replace(/\t/g,'\\tab ').replace(/[^\x20-\x7e]/g,unit => {
  const value = unit.charCodeAt()
  return `\\u${value>32767 ? value-65536 : value}?`
})
export function toRtf(blocks,title) {
  const colors = []
  function colorOf(value) {
    if (!colors.includes(value)) colors.push(value)
    return colors.indexOf(value)+1
  }
  function run({text,bold,italic,underline,strike,code,color,highlight}) {
    const codes = (bold ? '\\b' : '')+(italic ? '\\i' : '')+(underline ? '\\ul' : '')+(strike ? '\\strike' : '')+(code ? '\\f1' : '')+
      (color ? '\\cf'+colorOf(color) : '')+(highlight ? `\\chshdng0\\chcbpat${colorOf(highlight)}\\cb${colorOf(highlight)}` : '')
    // A space ends a control word. Without one, it would be a space in the text.
    return '{'+codes+(codes ? ' ' : '')+rtfText(text)+'}'
  }
  function line({type,runs,indent=0,marker},cell='') {
    const [size,before,after] = looks[type], left = indent*twips
    return `\\pard\\plain${cell}\\f0\\fs${size}\\sb${before}\\sa${cell ? 0 : after}`+(type==='line' ? '' : '\\keepn')+
      (left ? `\\li${left}` : '')+(marker ? `\\fi-${twips}` : '')+' '+(marker ? rtfText(marker.text)+'\\tab ' : '')+shown(runs).map(run).join('')
  }
  function table({columns,rows}) {
    const edge = side => `\\clbrdr${side}\\brdrs\\brdrw10`, borders = ['t','l','b','r'].map(edge).join('')
    return rows.map((cells,r) => {
      const shapes = cells.map(({column,colspan,rowspan,covered}) => (covered ? '\\clvmrg' : rowspan>1 ? '\\clvmgf' : '')+borders+
        `\\cellx${Math.round((column+colspan)*pageWidth/columns)}`).join('')
      const contents = cells.map(({covered,blocks:inside}) => {
        const lines = covered || !inside.length ? [{type:'line',runs:[]}] : inside
        return lines.map(block => line(block,'\\intbl')).join('\\par\n')+'\\cell\n'
      }).join('')
      return `\\trowd\\trgaph90\\trleft0${shapes}\n${contents}\\row\n`
    }).join('')+'\\pard\\plain\\fs12\\par\n'
  }
  const body = withTitle(blocks,title).map(block => block.type==='table' ? table(block) : line(block)+'\\par\n').join('')
  const palette = colors.map(value => ['red','green','blue'].map((name,i) =>
    `\\${name}${parseInt(value.slice(1+i*2,3+i*2),16)}`).join('')+';').join('')
  const rtf = `{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Arial;}{\\f1\\fmodern Courier New;}}{\\colortbl;${palette}}\n`+
    `\\paperw12240\\paperh15840\\margl1080\\margr1080\\margt1080\\margb1080\n${body}}`
  check(blocks,title,readRtf(rtf))
  return rtf
}
function readRtf(rtf) {
  let text = '', depth = 0, skipped = 0
  for (const [,unit,word,escaped,brace,plain] of rtf.matchAll(/\\u(-?\d+)\?|\\([a-z]+)(?:-?\d+)? ?|\\([\\{}])|([{}])|([^\\{}\r\n]+)/g)) {
    if (brace==='{') depth++
    if (brace==='}') {
      if (depth===skipped) skipped = 0
      depth--
    }
    if (word==='fonttbl' || word==='colortbl') skipped = depth
    if (!skipped) text += unit ? String.fromCharCode(+unit & 0xffff) : escaped || plain || ''
  }
  return depth ? '' : text
}

const xml = text => text.replace(/[&<>"]/g,mark => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[mark])
const words = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const documents = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packages = 'http://schemas.openxmlformats.org/package/2006'
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const wordText = text => text.split('\t').map(part => part && `<w:t xml:space="preserve">${xml(part)}</w:t>`).join('<w:tab/>')
export function toDocx(blocks,title) {
  // Word needs these properties in this order.
  const run = ({text,bold,italic,underline,strike,code,color,highlight},size) => '<w:r><w:rPr>'+
    (code ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : '')+(bold ? '<w:b/>' : '')+(italic ? '<w:i/>' : '')+
    (strike ? '<w:strike/>' : '')+(color ? `<w:color w:val="${color.slice(1)}"/>` : '')+`<w:sz w:val="${size}"/>`+
    (underline ? '<w:u w:val="single"/>' : '')+(highlight ? `<w:shd w:val="clear" w:color="auto" w:fill="${highlight.slice(1)}"/>` : '')+
    `</w:rPr>${wordText(text)}</w:r>`
  const levels = {heading:0,patient:0,title:1}
  function line({type,runs,indent=0,marker},cell) {
    const [size,before,after] = looks[type]
    return '<w:p><w:pPr>'+(type==='line' ? '' : '<w:keepNext/>')+`<w:spacing w:before="${before}" w:after="${cell ? 0 : after}"/>`+
      (indent ? `<w:ind w:left="${indent*twips}"${marker ? ` w:hanging="${twips}"` : ''}/>` : '')+
      (type==='line' ? '' : `<w:outlineLvl w:val="${levels[type]}"/>`)+'</w:pPr>'+
      (marker ? run({text:marker.text+'\t'},size) : '')+shown(runs).map(part => run(part,size)).join('')+'</w:p>'
  }
  function table({columns,rows}) {
    const width = Math.floor(pageWidth/columns)
    const edges = ['top','left','bottom','right','insideH','insideV'].map(side => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')
    return `<w:tbl><w:tblPr><w:tblW w:w="${width*columns}" w:type="dxa"/><w:tblBorders>${edges}</w:tblBorders></w:tblPr>`+
      `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>`+rows.map(cells => '<w:tr>'+cells.map(({colspan,rowspan,covered,blocks:inside}) =>
        `<w:tc><w:tcPr><w:tcW w:w="${width*colspan}" w:type="dxa"/>`+(colspan>1 ? `<w:gridSpan w:val="${colspan}"/>` : '')+
        (covered ? '<w:vMerge/>' : rowspan>1 ? '<w:vMerge w:val="restart"/>' : '')+'</w:tcPr>'+
        // Word reports a cell without a paragraph as damage.
        (covered || !inside.length ? '<w:p/>' : inside.map(block => line(block,true)).join(''))+'</w:tc>').join('')+'</w:tr>').join('')+
      '</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>'
  }
  const main = declaration+`<w:document xmlns:w="${words}"><w:body>`+
    withTitle(blocks,title).map(block => block.type==='table' ? table(block) : line(block)).join('')+
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>'
  const parsed = new DOMParser().parseFromString(main,'application/xml')
  check(blocks,title,parsed.querySelector('parsererror') ? '' : [...parsed.getElementsByTagNameNS(words,'t')].map(el => el.textContent).join(''))
  const type = name => `application/vnd.openxmlformats-officedocument.wordprocessingml.${name}+xml`
  return zip({
    '[Content_Types].xml':declaration+`<Types xmlns="${packages}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
      `<Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type('document.main')}"/>`+
      `<Override PartName="/word/styles.xml" ContentType="${type('styles')}"/></Types>`,
    '_rels/.rels':declaration+`<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${documents}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels':declaration+`<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${documents}/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml':declaration+`<w:styles xmlns:w="${words}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>`+
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>',
    'word/document.xml':main,
  })
}

const crcTable = Uint32Array.from({length:256},(_,value) => {
  for (let i=0;i<8;i++) value = value & 1 ? 0xedb88320 ^ (value>>>1) : value>>>1
  return value
})
const crcOf = data => ~data.reduce((crc,byte) => crcTable[(crc^byte) & 255] ^ (crc>>>8),-1) >>> 0
// A Word file is a ZIP archive. These parts are stored without compression.
function zip(files) {
  const parts = [], index = []
  let offset = 0
  function record(signature,...fields) {
    const view = new DataView(new ArrayBuffer(4+fields.reduce((size,[,bytes]) => size+bytes,0)))
    view.setUint32(0,signature,true)
    let at = 4
    for (const [value,bytes] of fields) {
      if (bytes===2) view.setUint16(at,value,true)
      else view.setUint32(at,value,true)
      at += bytes
    }
    return new Uint8Array(view.buffer)
  }
  for (const [path,text] of Object.entries(files)) {
    const name = new TextEncoder().encode(path), data = new TextEncoder().encode(text)
    // Version, flags, method, time, date (1 January 1980), checksum, sizes, name length, extra length.
    const common = [[20,2],[0,2],[0,2],[0,2],[33,2],[crcOf(data),4],[data.length,4],[data.length,4],[name.length,2],[0,2]]
    const local = record(0x04034b50,...common)
    parts.push(local,name,data)
    index.push(record(0x02014b50,[20,2],...common,[0,2],[0,2],[0,2],[0,4],[offset,4]),name)
    offset += local.length+name.length+data.length
  }
  const size = index.reduce((sum,part) => sum+part.length,0), count = Object.keys(files).length
  parts.push(...index,record(0x06054b50,[0,2],[0,2],[count,2],[count,2],[size,4],[offset,4],[0,2]))
  const file = new Uint8Array(offset+size+22)
  let at = 0
  for (const part of parts) {
    file.set(part,at)
    at += part.length
  }
  return file
}
