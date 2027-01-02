// Rules for the images kept with a patient. Nothing here needs a page, so it is tested in tests/node.
// An image is {id, patientId, docId, label, at, width, height, size}. label is the heading it was added under.
import { htmlOf } from './workspace.js'

export const maxSide = 2000, maxFile = 30*1024*1024
const maxStored = 8*1024*1024

export function fitSize(width,height) {
  const scale = Math.min(1,maxSide/Math.max(width,height))
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
}

// A file copied on a computer can bring its own name as text. Any other text is what was meant.
export const onlyNames = (text,names) => text.split(/[\r\n]+/).every(line =>
  !line.trim() || names.some(name => line.trim()===name || /[\\/]/.test(line) && line.trim().split(/[\\/]/).at(-1)===name))

// The patients named in the notes: in every version, or only in the newest one of each note.
export function idsIn(docs,{current=false}={}) {
  const found = new Set()
  const read = html => { for (const [,id] of html.matchAll(/data-patient-id="([^"]+)"/g)) found.add(id) }
  for (const doc of docs) {
    if (current) read(htmlOf(doc,doc.versions[0]))
    else {
      // Older versions keep their text in the pool.
      for (const block of doc.pool || []) read(block)
      for (const {html} of doc.versions) if (html) read(html)
    }
  }
  return found
}
export function unlinked(images,docs) {
  const ids = idsIn(docs,{current:true})
  return images.filter(image => !ids.has(image.patientId))
}

// One call with every byte would overflow the stack. Each part is a multiple of 3 bytes, so the results join.
const part = 3*8192
function encode(bytes) {
  const parts = []
  for (let i=0;i<bytes.length;i+=part) parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+part))))
  return parts.join('')
}
export const packImage = (image,bytes) => ({...image,data:encode(bytes)})

// A backup is untrusted input. Only known fields are kept, and an image that cannot be read is counted.
const check = ok => { if (!ok) throw new Error('Not a Folio image') }
const isId = value => typeof value==='string' && value.length>0 && value.length<=64
const isSide = value => Number.isInteger(value) && value>=1 && value<=maxSide
function readImage(entry) {
  check(entry && isId(entry.id) && isId(entry.patientId) && isId(entry.docId))
  const {id,patientId,docId,at,width,height,data} = entry
  check(Number.isFinite(at) && Math.abs(at)<=8.64e15 && isSide(width) && isSide(height))
  check(typeof data==='string' && data.length<=Math.ceil(maxStored/3)*4)
  const bytes = Uint8Array.from(atob(data),c => c.charCodeAt(0))
  check(bytes.length<=maxStored && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff)
  const label = typeof entry.label==='string' ? entry.label.slice(0,300) : ''
  return {image:{id,patientId,docId,label,at,width,height,size:bytes.length},bytes}
}
export function readImages(value) {
  if (value===undefined) return {images:[],damaged:0}
  if (!Array.isArray(value)) return {images:[],damaged:1}
  let damaged = 0
  const images = value.flatMap(entry => {
    try { return [readImage(entry)] } catch { damaged++; return [] }
  })
  return {images,damaged}
}
