// Saved AI instructions. Kept apart from templates and snippets, because older copies of Folio
// reject a library or backup that holds an entry they do not know.
const key = 'folio.skills.1'
export const skillLimit = 40000
export const skillResults = {text:'Writes new text',sections:'Updates sections'}

function readSkill(entry) {
  const isText = value => typeof value==='string' && !!value.trim()
  if (!entry || !isText(entry.id) || entry.id.length>100 || !isText(entry.name) || entry.name.length>80 ||
      !isText(entry.instructions) || entry.instructions.length>skillLimit || !Object.hasOwn(skillResults,entry.result)) return
  return {id:entry.id,name:entry.name.trim(),instructions:entry.instructions,result:entry.result,
    updated:Number.isFinite(entry.updated) ? entry.updated : 0}
}
// Known fields only. One unreadable skill never blocks the others, or the notes in the same backup.
export function readSkills(list=[]) {
  const all = Array.isArray(list) ? list : [null], skills = all.map(readSkill).filter(Boolean)
  return {skills,damaged:all.length-skills.length}
}
function stored() {
  const list = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (!Array.isArray(list)) throw new Error('Not a list of skills')
  return list
}
// `failed` means that the saved skills could not be read, so nothing may be written over them.
export function loadSkills() {
  try { return {skills:readSkills(stored()).skills,failed:false} }
  catch { return {skills:[],failed:true} }
}
// Throws when the browser cannot save. An entry this copy of Folio cannot read stays as it is.
export function saveSkills(skills) {
  localStorage.setItem(key,JSON.stringify([...skills,...stored().filter(entry => !readSkill(entry))]))
}
// Add what is missing. A skill with the same name or ID and other instructions arrives as a separate one.
export function mergeSkills(skills,incoming) {
  const all = [...skills]
  for (const skill of incoming) {
    if (all.some(({instructions,result}) => instructions===skill.instructions && result===skill.result)) continue
    const taken = name => all.some(other => other.name.toLowerCase()===name.toLowerCase())
    let {name,id} = skill
    for (let n=2;taken(name);n++) name = skill.name.slice(0,74)+' ('+n+')'
    if (all.some(other => other.id===id)) id = crypto.randomUUID()
    all.push({...skill,id,name})
  }
  return all
}

// A SKILL.md or text file as a draft for the form. Only the written instructions are used.
export function parseSkillFile(text,fileName='') {
  if (text.includes('\0') || text.startsWith('PK')) throw new Error('This is not a text file. If it is a packaged skill, unpack it and choose its SKILL.md.')
  const [,front='',body] = /^\uFEFF?(?:---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$))?([\s\S]*)$/.exec(text)
  const instructions = body.replace(/\r\n?/g,'\n').trim()
  if (!instructions) throw new Error('There are no instructions in this file.')
  const given = /^name:[ \t]*(.+)$/m.exec(front)?.[1].trim().replace(/^(['"])(.*)\1$/,'$2')
  const name = (given || /^#[ \t]+(.+)$/m.exec(instructions)?.[1] || fileName.replace(/\.[^.]*$/,'')).trim()
  const spaced = /\s/.test(name) ? name : name.replace(/[-_]+/g,' ')
  const warnings = []
  if (/\b(?:scripts|references|assets|templates)\/|\]\((?!https?:|#)[^)\s]+\)|\b[\w-]+\.(?:py|js|sh|md)\b|```(?:python|bash|sh|js)/i.test(instructions))
    warnings.push('This skill mentions other files or scripts. Folio uses only the instructions below, so those parts will not work.')
  if (/\b(?:docx|xlsx|pptx|pdf|html|artifact|spreadsheet)\b/i.test(instructions))
    warnings.push('Results in Folio are plain text. Instructions to make a file or a page will not work.')
  return {name:(spaced.charAt(0).toUpperCase()+spaced.slice(1)).slice(0,80),instructions,warnings}
}
