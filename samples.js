export const sections = [
  'Interval history', 'Neuro', 'Cardio/Vasc', 'Resp', 'Renal/GU', 'GI',
  'Endo', 'Heme', 'ID/Infect', 'Lines/Drains/Airway',
]

export function patientNote(bed, issue, summary='', notes=[], dispo='', flags='', layout) {
  return `<h1 data-band="patient">Bed ${bed} <strong>${issue}</strong></h1>` + patientBody(summary,notes,dispo,flags,layout)
}

export const sectionOrder = sections.map((_,i)=>i)

export function patientBody(summary='', notes=[], dispo='', flags='', layout) {
  return `<p>${summary}</p>` +
    (layout ?? sectionOrder).map(i => `<h2 data-band="${i}">${sections[i]}</h2><p>${notes[i] || ''}</p>`).join('') +
    `<p data-band="dispo"><strong>DISPO</strong> &nbsp; ${dispo}</p>
    <h2 data-band="flags">Review flags</h2><p>${flags}</p>`
}

// Fictional examples for practicing edits. No source documents are bundled.
const rounds = patientNote('04','Postoperative monitoring',
  'Day 2 after surgery. Admitted for close neurologic monitoring. Independent at baseline.',
  [
    'No acute events overnight. <strong><em><span style="color:#245abb">Morning imaging completed.</span></em></strong> Family updated at bedside.',
    '<strong># Postoperative exam</strong></p><p>Awake and oriented. Speech clear. Follows commands in all extremities.</p><p>– Exam unchanged from prior shift. <strong><span style="color:#126452">Final report pending.</span></strong>',
    'Sinus rhythm overnight. No new events on telemetry.',
    'Comfortable on room air. <em>Up in chair this morning.</em>',
    'Voiding independently. Intake and output reviewed.',
    'Tolerating breakfast without nausea.',
    'Morning labs reviewed.',
    'No interval change.',
    'Afebrile overnight.',
    'Peripheral IV × 2.'
  ],'Neuro ICU · Family meeting at 11 AM', '<strong>***</strong> Confirm final imaging report before handoff.') +
  patientNote('07','Seizure monitoring','Admitted for monitoring after a witnessed event.',
    ['No reported events overnight.', 'Awake and conversant. <em>EEG report pending.</em>'], 'Neuro ICU', 'Confirm EEG report.') +
  patientNote('09','Stroke observation','Admitted for observation. Speech improving since arrival.',
    ['Family at bedside this morning.', '<strong># Exam</strong> Alert. Mild word-finding difficulty.'], 'Awaiting bed assignment.')

export function makeDoc(folder, title = '', html = '<p></p>', rounds = false) {
  const at = Date.now()
  return { id:crypto.randomUUID(), folder, created:at, rounds, versions:[{ title, html, at }] }
}
export function samples() {
  return [
    makeDoc('NICU','Neuro ICU Rounds',rounds,true),
    makeDoc('NICU','Family Updates','<h2>Discussion notes</h2><p></p><h2>Questions for the team</h2><p></p>'),
    makeDoc('Personal','Weekly Reflection','<h2>What went well?</h2><p></p><h2>Next week</h2><p></p>'),
    makeDoc('Personal','Reading List','<h2>Up next</h2><ul><li>The Creative Act</li><li>A Room of One’s Own</li></ul>'),
  ]
}
