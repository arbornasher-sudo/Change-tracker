import { imageStore } from './image-store.js'
import { prepareImage, drawImage, decodes } from './image-file.js'
import { countOf } from './compare-view.js'
import { element, action } from './condensed-view.js'
import { idsIn, unlinked, packImage } from './patient-images.js'

const added = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})

// The images in a paste or a drop, as files.
export const imagesIn = data => [...data?.files || []].filter(({type,name}) =>
  (type.startsWith('image/') && type!=='image/svg+xml') || /\.hei[cf]$/i.test(name))

// The panel of images beside a rounds note. The editor supplies what is on the page:
// target() is the current patient as {docId, pos, id, label, readOnly}, patients() the same for every patient in the
// open note, documents() every note, identify(pos) gives a heading its lasting ID, renew(pos) a new one, show() opens the panel and changed(docId) saves that note.
export function setupImages({panel,toggle,dialog,openDialog,notify,show,target,patients,documents,identify,renew,changed}) {
  const name = panel.querySelector('.heading strong'), choose = panel.querySelector('#addImages')
  const input = panel.querySelector('input'), cards = panel.querySelector('#imageCards'), badge = toggle.querySelector('b')
  let images = [], failed = false, drawn, turn = 0, chosen, viewed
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
  const keyOf = (who,all) => JSON.stringify([who?.docId,who?.pos,who?.label,who?.readOnly,all.map(p => [p.id,p.label])])
  function follow() {
    if (keyOf(target(),patients())!==drawn) draw()
  }
  // Copied or split headings can hold the same ID. Then nobody can tell whose the images are without asking.
  const sharing = (who,all) => {
    const same = who?.id ? all.filter(p => p.id===who.id) : []
    return same.length>1 && images.some(image => image.patientId===who.id) ? same : []
  }
  function draw() {
    const who = target(), all = patients(), same = sharing(who,all)
    const mine = who?.id && !same.length ? images.filter(image => image.patientId===who.id) : []
    drawn = keyOf(who,all)
    badge.hidden = !mine.length
    badge.textContent = mine.length
    toggle.title = who ? countOf(mine.length,'image')+' · '+who.label : 'Images'
    // A picture that finishes loading after this belongs to an earlier view.
    const now = ++turn
    if (panel.hidden) return
    name.textContent = who ? 'Images · '+who.label : 'Images'
    choose.disabled = !who || who.readOnly || failed || !!same.length
    // Most images belong to a patient in this note. The other notes are read only for the rest.
    const here = new Set(all.map(p => p.id)), others = images.filter(image => !here.has(image.patientId))
    const loose = others.length ? unlinked(others,documents()) : []
    for (const id of pictures.keys()) if (![...mine,...loose].some(image => image.id===id)) pictures.delete(id)
    const open = !!cards.querySelector('details')?.open
    cards.replaceChildren()
    const say = text => cards.append(element('p',text,'emptyComments'))
    if (failed) return say('Images are not available because this browser limits storage.')
    if (same.length) ask(same)
    else if (!who) say('Click in a patient’s note to see their images.')
    else if (loading.get(who.id)) say('Adding…')
    // A version from before the first image has no lasting ID to match, so nobody knows whether there are any.
    else if (who.readOnly && !who.id) say('Images added after this version was saved are not shown here. Go back to the current version to see them.')
    else if (!mine.length) say('No images yet.')
    const own = element('div','','patientImages')
    cards.append(own)
    const waiting = mine.flatMap(image => card(own,image,mine,who))
    if (loose.length) {
      const list = element('details','','unlinkedImages'), rest = loose.flatMap(image => card(list,image,loose))
      list.prepend(element('summary','Not linked to a patient ('+loose.length+')'))
      list.open = open
      // Their pictures are read only when someone looks.
      list.ontoggle = () => { if (list.open && now===turn) fill(rest.splice(0),now) }
      cards.append(list)
    }
    fill(waiting,now)
  }
  function ask(same) {
    const box = element('div','','imageOwners')
    box.append(element('p',(same.length===2 ? 'Two' : same.length)+' patients share these images. Whose are they?'))
    for (const [p,text] of named(same)) {
      const pick = element('button',text,'outlined')
      pick.disabled = p.readOnly
      pick.onclick = () => {
        const now = patients().filter(other => other.id===p.id)
        if (!now.some(other => other.pos===p.pos && other.label===p.label)) return draw()
        for (const {pos} of now) if (pos!==p.pos) renew(pos)
        draw()
        panel.focus()
      }
      box.append(pick)
    }
    cards.append(box)
  }
  // Two entries can even have the same heading. Their order in the note tells them apart.
  const named = list => list.map((p,i) => {
    const twins = list.filter(other => other.label===p.label)
    return [p,p.label+(twins.length>1 ? ' (entry '+(twins.indexOf(p)+1)+')' : '')]
  })
  const origin = (image,who) => image.label && image.label!==who?.label ? 'Added under '+image.label : ''
  // Returns what is still to be drawn: nothing, or this image and its place.
  function card(place,image,list,who) {
    const box = element('div','','imageCard'), thumb = element('button','','imageThumb')
    thumb.ariaLabel = 'Open image added '+added(image.at)
    thumb.dataset.image = image.id
    thumb.style.aspectRatio = image.width+'/'+image.height
    thumb.onclick = () => view(image,list,who)
    box.append(thumb,element('small',added(image.at)))
    if (origin(image,who)) box.append(element('small',origin(image,who),'imageOrigin'))
    place.append(box)
    if (!pictures.has(image.id)) return [[image,thumb]]
    thumb.append(pictures.get(image.id))
    return []
  }
  const unreadable = () => element('span','This image could not be read.','imageMissing')
  // One at a time, so a patient with many images does not fill the memory of a tablet.
  async function fill(waiting,now) {
    for (const [image,thumb] of waiting) {
      if (now!==turn) return
      const canvas = element('canvas')
      try { await drawImage(await imageStore.bytes(image.id),canvas,600) }
      catch {
        if (now===turn) thumb.replaceChildren(unreadable())
        continue
      }
      if (now!==turn) return
      pictures.set(image.id,canvas)
      thumb.append(canvas)
    }
  }

  // Full screen. `list` is the patient's images, or those without a patient. Then there is no `who`.
  function view(image,list,who) {
    const title = who?.label || 'Not linked to a patient', readOnly = patients().some(p => p.readOnly)
    const stage = element('button','','imageStage'), frame = element('div','','imageFrame'), about = element('small')
    const step = (text,by) => action(text,() => go(by),'outlined')
    const back = step('Previous image',-1), next = step('Next image',1)
    const move = action('Move to another patient',() => choices(true),'outlined'), remove = action('Delete',erase,'outlined')
    const steps = element('div','','imageSteps'), targets = element('div','','imageTargets')
    move.disabled = remove.disabled = readOnly
    steps.append(back,next,move,remove)
    targets.hidden = true
    frame.append(stage)
    openDialog(title,frame,about,steps,targets)
    dialog.classList.add('imageViewer')
    const leave = new AbortController()
    let request = 0
    viewed = image
    paint()
    stage.focus()
    function size(actual) {
      frame.classList.toggle('actualSize',actual)
      stage.ariaLabel = actual ? 'Fit image to screen' : 'Show image at actual size'
    }
    async function paint() {
      const at = list.indexOf(viewed), now = ++request, canvas = element('canvas')
      dialog.querySelector('#dialogTitle').textContent = title+' · '+(at+1)+' of '+list.length
      about.textContent = ['Added '+added(viewed.at),origin(viewed,who)].filter(Boolean).join(' · ')
      back.disabled = !at
      next.disabled = at===list.length-1
      back.hidden = next.hidden = list.length<2
      choices(false)
      size(false)
      stage.replaceChildren()
      let shown = canvas
      try { await drawImage(await imageStore.bytes(viewed.id),canvas) } catch { shown = unreadable() }
      if (now===request) stage.replaceChildren(shown)
    }
    function go(by) {
      const other = list[list.indexOf(viewed)+by]
      if (!other) return
      viewed = other
      paint()
      // A button that was just disabled would lose the focus, and the arrow keys with it.
      if (!dialog.contains(document.activeElement) || document.activeElement.disabled) stage.focus()
    }
    function choices(on) {
      const had = targets.contains(document.activeElement)
      targets.hidden = !on
      if (!on) { if (had) move.focus(); return }
      const others = patients().filter(p => p.pos!==who?.pos)
      targets.replaceChildren(element('p',others.length ? 'Move this image to:' : 'There is no other patient in this note.'),
        ...named(others).map(([p,text]) => action(text,() => give(p),'outlined')),action('Cancel',() => choices(false)))
      targets.querySelector('button').focus()
    }
    async function give(to) {
      const image = viewed, all = patients(), room = all.find(p => p.pos===to.pos && p.label===to.label)
      if (!room) return notify('The patient list changed, so nothing was moved. Try again.')
      if (sharing(room,all).length) return notify('Two patients share images there. Open Images on that patient to choose first.')
      const moved = await change(() => imageStore.move([image.id],{patientId:identify(room.pos),docId:room.docId,label:room.label}),'moved')
      if (moved===undefined) return
      if (moved) changed(room.docId)
      notify(moved ? 'Image moved to '+room.label : 'This image was deleted in another tab.')
    }
    async function erase() {
      const image = viewed, doc = target()?.docId ?? patients()[0]?.docId
      if (!confirm('Delete this image? It is removed from every day’s note and cannot be undone.')) return
      if (await change(async () => { await imageStore.remove([image.id]); return true },'deleted')===undefined) return
      if (doc) changed(doc)
      notify('Image deleted')
    }
    async function change(work,word) {
      move.disabled = remove.disabled = true
      let result
      try { result = await work() }
      catch {
        move.disabled = remove.disabled = false
        notify('The image was not '+word+'. Try again.')
        return
      }
      await refresh()
      if (!leave.signal.aborted) dialog.close()
      return result
    }
    stage.onclick = () => size(!frame.classList.contains('actualSize'))
    dialog.addEventListener('keydown',event => {
      const by = {ArrowLeft:-1,ArrowRight:1}[event.key]
      // At its own size, the arrow keys scroll the image.
      // In the list of patients to move to, they must not change the image.
      if (!by || !targets.hidden || event.altKey || event.ctrlKey || event.metaKey || frame.classList.contains('actualSize')) return
      event.preventDefault()
      go(by)
    },{signal:leave.signal})
    dialog.addEventListener('close',() => {
      leave.abort()
      request++
      const thumb = cards.querySelector('[data-image="'+viewed.id+'"]')
      viewed = undefined
      // The panel is never left without the focus, so it stays on this patient.
      ;(thumb || panel).focus()
    },{signal:leave.signal})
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
    if (sharing(room,patients()).length) return notify('Two patients share these images. Choose whose they are first.')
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

  // Undo or redo took these patients, or their lasting IDs, out of the note. Their images must not seem deleted.
  function lost(rooms) {
    const gone = rooms.filter(({id}) => images.some(image => image.patientId===id))
    if (gone.length) notify('Images of '+(gone.length===1 ? gone[0].label : countOf(gone.length,'patient'))+
      ' are no longer with this note. They were not deleted.')
  }

  // The images that only these documents still name, for when one is deleted for good.
  async function only(doc) {
    await refresh()
    const ids = idsIn([doc]), kept = idsIn(documents().filter(d => d!==doc))
    return images.filter(({patientId}) => ids.has(patientId) && !kept.has(patientId))
  }
  async function forget(list) {
    if (!list.length) return
    try { await imageStore.remove(list.map(({id}) => id)) }
    catch { notify('The document was deleted. Its images could not be, and are listed in Images.') }
    await refresh()
  }

  // Everything stored, for a backup. An image whose bytes are gone is counted, not left out without a word.
  async function pack() {
    const packed = []
    let missing = 0
    for (const image of await imageStore.list()) {
      const bytes = await imageStore.bytes(image.id)
      if (bytes) packed.push(packImage(image,bytes))
      else missing++
    }
    return {packed,missing}
  }
  // Images read from a backup. Returns how many were added and how many are not pictures.
  async function restore(entries) {
    const good = []
    for (const entry of entries) if (await decodes(entry.bytes)) good.push(entry)
    const count = good.length ? await imageStore.restore(good) : 0
    await refresh()
    return {count,damaged:entries.length-good.length}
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
  return {toggle:open,refresh,follow,add,target,lost,only,forget,pack,restore,get all() { return images },get failed() { return failed },get open() { return !panel.hidden }}
}
