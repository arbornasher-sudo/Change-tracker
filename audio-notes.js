import { clipStore } from './audio-store.js'

export const clipLimit = 10*60*1000
const slice = 3000
const problems = {
  NotAllowedError:'This page is not allowed to use the microphone. Allow it in the browser’s settings for this page, then try again. Safari may refuse when Folio is opened as a file instead of from a web address.',
  NotFoundError:'No microphone was found.',
}
const unsupported = 'This browser cannot record here. Safari needs Folio opened from a secure web address, not as a file.'

// One tab records at a time. Resolves to a function that lets go, or null while another tab holds it.
function claim() {
  if (!navigator.locks) return Promise.resolve(() => {})
  return new Promise(resolve => {
    navigator.locks.request('folio.recording',{ifAvailable:true},lock => lock ? new Promise(free => resolve(free)) : resolve(null))
      .catch(() => resolve(null))
  })
}

// onStop(clip,reason) runs once a recording is stored. Reasons: saved, moved, limit, lost, storage, empty.
export function createRecorder({onStop,onTick}) {
  let active = null, starting = false
  // `still` says whether the patient is still on screen after the microphone prompt.
  async function start(who,still) {
    if (active || starting) return
    starting = true
    let free, stream, clip
    const release = () => { stream?.getTracks().forEach(track => track.stop()); free?.() }
    try {
      const type = ['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(type => window.MediaRecorder?.isTypeSupported(type))
      if (!navigator.mediaDevices?.getUserMedia || !type) throw new Error(unsupported)
      free = await claim()
      if (!free) throw new Error('Another Folio tab is recording. Stop it there first.')
      try { stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false}}) }
      catch (error) { throw new Error(problems[error.name] || 'The microphone could not be started. Another app may be using it.') }
      if (!still()) return release()
      clip = {...who,id:crypto.randomUUID(),type:type.split(';')[0],at:Date.now(),ms:0,state:'recording'}
      try { await clipStore.begin(clip) }
      catch { throw new Error('This browser has no space or permission to store a recording, so nothing was recorded.') }
      try { run(clip,new MediaRecorder(stream,{mimeType:type,audioBitsPerSecond:32000}),stream,release) }
      catch { throw new Error('The recording could not be started in this browser.') }
    } catch (error) {
      release()
      if (clip) clipStore.remove(clip.id).catch(() => {})
      throw error
    } finally { starting = false }
  }
  function run(clip,recorder,stream,release) {
    const since = performance.now(), elapsed = () => Math.min(clipLimit,Math.round(performance.now()-since))
    let parts = 0, kept = 0, writes = Promise.resolve(), wake, reason
    const ended = new Promise(resolve => recorder.onstop = resolve)
    const stop = why => {
      if (reason) return finished
      reason = why
      clearInterval(timer)
      clip.ms = elapsed()
      if (recorder.state!=='inactive') recorder.stop()
      return finished
    }
    recorder.ondataavailable = ({data}) => {
      if (!data.size) return
      const n = parts++, ms = reason ? clip.ms : elapsed()
      writes = writes.then(async () => { 
        if (reason==='storage') return
        await clipStore.append(clip.id,n,await data.arrayBuffer(),ms)
        kept++
      }).catch(() => { if (reason) reason = 'storage'; else stop('storage') })
    }
    // A recorder that cannot start throws here, before anything counts as recording.
    recorder.start(slice)
    recorder.onerror = () => stop('lost')
    for (const track of stream.getTracks()) track.onended = () => stop('lost')
    // Store what there is before a screen lock or a switch to another app.
    const flushPart = () => { if (recorder.state==='recording') recorder.requestData() }
    const hide = () => { if (document.hidden) flushPart() }
    // WebKit can deliver visibilitychange after pagehide, when the document
    // can no longer read a fresh Blob. Request the last chunk earlier instead.
    const detach = () => {
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('beforeunload',flushPart)
      window.removeEventListener('pagehide',detach)
    }
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('beforeunload',flushPart)
    window.addEventListener('pagehide',detach)
    const timer = setInterval(() => {
      if (performance.now()-since>=clipLimit) stop('limit')
      else onTick(elapsed())
    },250)
    navigator.wakeLock?.request('screen').then(lock => { if (reason) lock.release(); else wake = lock }).catch(() => {})
    const finished = (async () => {
      await ended
      // The last part can arrive with the stop, and its write can still fail.
      await writes
      stop('lost')
      detach()
      wake?.release().catch(() => {})
      if (!kept) {
        if (reason!=='storage') reason = 'empty'
        await clipStore.remove(clip.id).catch(() => {})
      } else {
        // A failed final write can leave a playable but incomplete recording.
        const interrupted = reason==='lost' || reason==='storage'
        await clipStore.update(clip.id,{ms:clip.ms,state:'saved',interrupted}).catch(() => {})
      }
      active = null
      release()
      await onStop(clip,reason,kept>0)
      return kept>0
    })()
    active = {clip,stop}
    onTick(0)
  }
  return {
    start,
    get clip() { return active?.clip },
    stop:reason => active?.stop(reason),
    // A page that closed while recording left its clip open. What was stored can still be used.
    async recover() {
      if (active || starting) return
      const free = await claim()
      if (!free) return
      try {
        for (const {id,state,ms} of await clipStore.list()) {
          if (state!=='recording') continue
          if (ms) await clipStore.update(id,{state:'saved',interrupted:true})
          else await clipStore.remove(id)
        }
      } catch { /* The list reports storage problems. */ }
      finally { free() }
    },
  }
}
