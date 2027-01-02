import { fitSize, maxFile, maxSide } from './patient-images.js'

// Images are read and drawn on a canvas. The security policy in page.html blocks image elements, and stays as it is.
async function decode(blob) {
  // Turn a phone photo the right way up.
  try { return await createImageBitmap(blob,{imageOrientation:'from-image'}) }
  catch (error) {
    // Older browsers do not know this option.
    if (error instanceof TypeError) return createImageBitmap(blob)
    throw error
  }
}
// A file as a new, smaller JPEG. This also drops hidden details, such as the place a photo was taken.
// Rejects with the message `size` or `read`.
export async function prepareImage(file) {
  if (file.size>maxFile) throw new Error('size')
  let bitmap
  try {
    if (/svg/i.test(file.type) || /\.svgz?$/i.test(file.name || '')) throw new Error('read')
    bitmap = await decode(file)
    const {width,height} = fitSize(bitmap.width,bitmap.height)
    const canvas = Object.assign(document.createElement('canvas'),{width,height}), context = canvas.getContext('2d')
    // JPEG has no transparency. Without this, a clear background would turn black.
    context.fillStyle = 'white'
    context.fillRect(0,0,width,height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap,0,0,width,height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.9))
    if (blob?.type!=='image/jpeg') throw new Error('read')
    return {bytes:new Uint8Array(await blob.arrayBuffer()),width,height}
  } catch { throw new Error('read') }
  finally { bitmap?.close() }
}
// Whether bytes from a backup really are a picture of an allowed size.
export async function decodes(bytes) {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/jpeg'})), {width,height} = bitmap
    bitmap.close()
    return Math.max(width,height)<=maxSide
  } catch { return false }
}
// Draw stored bytes, with the longer side at most limit pixels.
export async function drawImage(bytes,canvas,limit=Infinity) {
  const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
  try {
    const scale = Math.min(1,limit/Math.max(bitmap.width,bitmap.height))
    canvas.width = Math.max(1,Math.round(bitmap.width*scale))
    canvas.height = Math.max(1,Math.round(bitmap.height*scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap,0,0,canvas.width,canvas.height)
  } finally { bitmap.close() }
}
