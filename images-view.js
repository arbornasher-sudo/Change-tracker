import { imageStore } from './image-store.js'
import { prepareImage, drawImage } from './image-file.js'
import { countOf } from './compare-view.js'
import { element } from './condensed-view.js'

const added = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})

// The images in a paste or a drop, as files.
export const imagesIn = data => [...data?.files || []].filter(({type,name}) =>
  (type.startsWith('image/') && type!=='image/svg+xml') || /\.hei[cf]$/i.test(name))

// The panel of images beside a rounds note. The editor supplies what is on the page:
// target() is the current patient as {docId, pos, id, label, readOnly}, patients() the same for every patient in the
// open note, identify(pos) gives a heading its lasting ID, show() opens the panel and changed(docId) saves that note.
export function setupImages({panel,toggle,notify,show,target,patients,identify,changed}) {
  const name = panel.querySelector('.heading strong'), choose = panel.querySelector('#addImages')
  const input = panel.querySelector('input'), cards = panel.querySelector('#imageCards'), badge = toggle.querySelector('b')
  let images = [], failed = false, drawn, turn = 0, chosen
  // Pictures already drawn for the patient in the panel, and how many are still being added for each patient.
  const pictures = new Map(), loading = new Map()

  async function refresh() {
    const before = JSON.stringify([failed,images])
    try {
      images = (await imageStore.list()).sort((a,b) => b.at-a.at)
      failed = false
    } catch { failed = true }
    // Drawing again would take the keyboard focus away, so do it only for a change.
    if (JSON.stringify([failed,images])!==before) draw()
  }
  const keyOf = who => who ? JSON.stringify([who.docId,who.pos,who.id,who.label,who.readOnly]) : ''
  function follow() {
    if (keyOf(target())!==drawn) draw()
  }
  function draw() {
    const who = target(), mine = who?.id ? images.filter(image => image.patientId===who.id) : []
    drawn = keyOf(who)
    badge.hidden = !mine.length
    badge.textContent = mine.length
    toggle.title = who ? countOf(mine.length,'image')+' · '+who.label : 'Images'
    // A picture that finishes loading after this belongs to an earlier view.
    const now = ++turn
    if (panel.hidden) return
    name.textContent = who ? 'Images · '+who.label : 'Images'
    choose.disabled = !who || who.readOnly || failed
    for (const id of pictures.keys()) if (!mine.some(image => image.id===id)) pictures.delete(id)
    cards.replaceChildren()
    const say = text => cards.append(element('p',text,'emptyComments'))
    if (failed) return say('Images are not available because this browser limits storage.')
    if (!who) return say('Click in a patient’s note to see their images.')
    if (loading.get(who.id)) say('Adding…')
    else if (!mine.length) say('No images yet.')
    const waiting = []
    for (const image of mine) {
      const card = element('div','','imageCard'), thumb = element('button','','imageThumb')
      thumb.ariaLabel = 'Image added '+added(image.at)
      thumb.style.aspectRatio = image.width+'/'+image.height
      card.append(thumb,element('small',added(image.at)))
      cards.append(card)
      if (pictures.has(image.id)) thumb.append(pictures.get(image.id))
      else waiting.push([image,thumb])
    }
    fill(waiting,now)
  }
  // One at a time, so a patient with many images does not fill the memory of a tablet.
  async function fill(waiting,now) {
    for (const [image,thumb] of waiting) {
      if (now!==turn) return
      const canvas = element('canvas')
      try { await drawImage(await imageStore.bytes(image.id),canvas,600) }
      catch {
        if (now===turn) thumb.replaceWith(element('p','This image could not be read.','imageMissing'))
        continue
      }
      if (now!==turn) return
      pictures.set(image.id,canvas)
      thumb.append(canvas)
    }
  }
  function open(on) {
    panel.hidden = !on
    toggle.ariaExpanded = String(on)
    if (!on) {
      cards.replaceChildren()
      pictures.clear()
    }
    draw()
  }

  // `to` was read when the person acted. The note may have changed since, for example while a camera was open.
  async function add(files,to) {
    if (!files.length || !to) return
    if (to.readOnly) return notify('Go back to the current version to add images.')
    const room = patients().find(p => p.docId===to.docId && p.pos===to.pos && p.label===to.label)
    if (!room) return notify('The patient list changed, so nothing was added. Try again.')
    // The patient is settled before anything is waited for.
    const {docId,label} = to, patientId = identify(to.pos), problems = []
    const wait = by => loading.set(patientId,(loading.get(patientId) || 0)+by)
    let count = 0
    wait(1)
    show()
    draw()
    for (const file of files) {
      let ready
      try { ready = await prepareImage(file) }
      catch (error) {
        problems.push((file.name || 'The image')+(error.message==='size' ? ' is over 30 MB.' : ' could not be read as an image.'))
        continue
      }
      const {bytes,width,height} = ready
      try {
        await imageStore.add({id:crypto.randomUUID(),patientId,docId,label,at:Date.now(),width,height,size:bytes.length},bytes)
        count++
      } catch {
        problems.push('The image was not saved. Check available space.')
        break
      }
    }
    wait(-1)
    if (count) changed(docId)
    await refresh()
    draw()
    const done = count ? [(count===1 ? 'Image' : count+' images')+' added to '+label] : []
    notify([...done,...problems].join('. ').replace(/\.\. /g,'. '))
  }

  choose.onclick = () => { chosen = target(); input.click() }
  input.onchange = () => {
    const files = [...input.files], to = chosen ?? target()
    chosen = undefined
    input.value = ''
    add(files,to)
  }
  // Keep the caret in the note, since it names the patient.
  toggle.onmousedown = event => event.preventDefault()
  // Another tab may have added or deleted images.
  window.addEventListener('focus',refresh)
  refresh()
  return {toggle:open,refresh,follow,add,target,get open() { return !panel.hidden }}
}
