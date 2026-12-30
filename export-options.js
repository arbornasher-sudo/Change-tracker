import { sections } from './samples.js'
import { local } from './storage.js'
import { defaults, readSettings } from './condensed.js'

export const sectionNames = {summary:'Summary',...sections,dispo:'Dispo',flags:'Review flags',other:'Other headings'}
export const bands = ['summary',...sections.map((_,i) => String(i)),'dispo','flags','other']
export const fields = {bed:'Bed',label:'Patient / primary issue',...sectionNames,items:'Open items',seen:'Seen today'}
export const keys = ['bed','label',...bands,'items','seen']
export const categories = {task:'Unchecked tasks',placeholder:'*** placeholders',flag:'Review flags'}
const range = (start,end,step=1) => Array.from({length:1+Math.round((end-start)/step)},(_,i) => +(start+i*step).toFixed(2))
export const choices = {
  size:range(7,14,.5),columns:[1,2,3,4],paper:['letter','a4'],orientation:['portrait','landscape'],
  margins:['Standard','Medium','Wide'],spacing:['tight','normal','open','custom'],leading:range(1.05,1.8,.05),
  gap:['Auto',...range(0,12)],patientGap:['Auto',...range(0,18)],gutter:[6,10,16],
  font:['Sans serif','Serif','Monospace'],color:['full','light','mono','custom'],
  flow:['Continuous','New column','New page'],sectionStyle:['Inline','Separate line','Compact'],
  headingStyle:['Filled','Outline','Minimal'],separator:['None','Thin','Strong'],
  empty:['Combined','Individual','Hidden'],headingSize:range(100,150,5),labelSize:[80,88,95,100,110,120],
  format:['Table','Cards'],cardColumns:[1,2],align:['left','center','right'],padding:[2,4,6],
  warning:['Count','Section names','Off'],list:['Bullets','Checkboxes','Compact'],blank:['Dash','Blank']
}
export const common = {...defaults,orientation:'portrait',margins:'Standard',font:'Sans serif',leading:1.2,
  gap:'Auto',patientGap:'Auto',gutter:10,flow:'Continuous',sectionStyle:'Inline',headingStyle:'Filled',
  separator:'None',headingSize:115,labelSize:88,patientBold:true,sectionBold:true,summaryBold:false,dispoBold:false,
  flagsBold:false,ink:true,highlights:true,patientColor:'#2e3a4e',sectionColor:'#126452',summaryColor:'#2e3a4e',
  dispoColor:'#ebf3fb',flagsColor:'#fff8e1',showTitle:true,showDate:true,showTime:false,showCount:false,
  repeat:false,numbers:true}
const pdf = {...common,empty:'Combined',above:true,links:true,emphasize:false,sections:bands}
const hand = {...common,size:9.5,spacing:'normal',format:'Table',cardColumns:1,align:'left',padding:4,borders:true,
  stripes:false,hideEmpty:true,blank:'Dash',warning:'Count',general:true,grouped:false,list:'Bullets',showTime:true,
  showDate:false,together:true,fields:['bed','label','dispo','items'],types:Object.keys(categories),widths:{}}
const pdfPresets = {
  'Daily rounds':{},'Maximum density':{columns:3,size:7},Notability:{size:8.5,color:'light',gap:3,patientGap:7},
  'Easy reading':{columns:1,size:11,spacing:'open'},'Ink saver':{color:'mono',headingStyle:'Minimal'},
  'Summary and interval':{sections:['summary','0'],above:false},
  'Neuro focused':{sections:['summary','0','1','9','dispo','flags'],above:false}
}
const handPresets = {
  'Standard handoff':{},'Overnight coverage':{fields:['bed','label','summary','0','dispo','items','flags']},
  'Task list':{fields:['bed','label','items']},Disposition:{fields:['bed','label','dispo','items']},
  'Detailed handoff':{format:'Cards',fields:['bed','label','summary','0','1','9','dispo','items','flags']}
}

// Never serialize the dialog state. Only known values from the settings schema may cross sessions.
const content = new Set(['above','links','sections','fields','types','general','warning'])
function checked(base,raw,layoutOnly=false) {
  const result = structuredClone(base)
  for (const [key,fallback] of Object.entries(base)) {
    if (layoutOnly && content.has(key)) continue
    const v = raw?.[key]
    if (Array.isArray(fallback)) {
      const valid = {sections:bands,fields:keys,types:Object.keys(categories)}[key]
      if (Array.isArray(v) && v.length<=valid.length && v.every(x => valid.includes(x)) &&
        new Set(v).size===v.length && (key!=='fields' || v[0]==='bed' && v[1]==='label')) result[key] = v.slice()
    } else if (key==='widths') {
      result.widths = Object.fromEntries(keys.filter(k => [1,2,3,4].includes(v?.[k])).map(k => [k,v[k]]))
    } else if (choices[key]?.includes(v) || typeof fallback==='boolean' && typeof v==='boolean' ||
      key.endsWith('Color') && typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v)) result[key] = v
  }
  if (result.orientation==='portrait') result.columns = Math.min(result.columns,3)
  return result
}

export function preferences(handoff) {
  const base = handoff ? hand : pdf
  const builtins = Object.entries(handoff ? handPresets : pdfPresets).map(([name,values]) =>
    ({name,settings:checked(base,values),builtin:true}))
  const key = 'folio.exports.'+(handoff ? 'handoff' : 'pdf')+'.1'
  let saved
  try { saved = JSON.parse(local.get(key)) } catch { /* damaged preferences */ }
  const custom = []
  if (Array.isArray(saved?.custom)) for (const entry of saved.custom) {
    if (typeof entry?.name==='string' && entry.name.trim() && entry.name.length<=60 &&
      ![...builtins,...custom].some(p => p.name===entry.name)) {
      custom.push({name:entry.name,settings:checked(base,entry.settings)})
    }
  }
  const settings = checked(base,saved?.layout ?? (handoff ? {} : readSettings(local.get('folio.condensed'))),true)
  function save() {
    const layout = checked(base,settings,true)
    for (const k of content) delete layout[k]
    return local.set(key,JSON.stringify({layout,custom}))
  }
  return {base,builtins,custom,settings,save}
}
