// The editor's schema without a page, assembled as showPage() in editor.js does.
import { Extension, getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Code from '@tiptap/extension-code'
import CodeBlock from '@tiptap/extension-code-block'
import { Highlight } from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import { Comment, RoomLink } from '../../annotations.js'
import { Added } from '../../timed-edits.js'
import { RoomStatus } from '../../rounding.js'

// bands is defined inside editor.js, which needs a page. Its attributes are the same here.
const bands = Extension.create({
  name:'bands',
  addGlobalAttributes() {
    return [{types:['heading','paragraph'],attributes:{band:{default:null,keepOnSplit:false,
      parseHTML:el => el.dataset.band || null,renderHTML:attrs => attrs.band ? {'data-band':attrs.band} : {}}}},
      {types:['heading'],attributes:{patientId:{default:null,keepOnSplit:false,
        parseHTML:el => el.dataset.patientId || null,
        renderHTML:attrs => attrs.patientId ? {'data-patient-id':attrs.patientId} : {}}}}]
  },
})
export const schema = getSchema([
  StarterKit.configure({link:false,code:false,codeBlock:false,heading:{levels:[1,2,3]}}),
  Code.extend({excludes:'code'}), CodeBlock.extend({marks:'added bold italic textStyle roomLink comment'}),
  Comment, RoomLink, Added, RoomStatus, bands, TextStyle, Color, Highlight.configure({multicolor:true}), TableKit, TaskList, TaskItem,
])

export const line = (value,attrs={}) => schema.node('paragraph',attrs,value ? [schema.text(value)] : [])
const heading = (value,attrs) => schema.node('heading',attrs,[schema.text(value)])
// A patient summary with its sections, in the shape the editor saves.
export const patient = (bed,issue,id,blocks=[]) => [heading('Bed '+bed+' '+issue,{level:1,band:'patient',patientId:id}),...blocks.flat()]
export const section = (name,band,value,attrs={}) => [heading(name,{level:2,band,...attrs}),line(value)]
export const dispo = (value,attrs={}) => line('DISPO   '+value,{band:'dispo',...attrs})
export const task = (value,checked=false) => schema.node('taskList',null,schema.node('taskItem',{checked},line(value)))
export const bullet = value => schema.node('bulletList',null,schema.node('listItem',null,line(value)))
export const note = (...blocks) => schema.node('doc',null,blocks.flat(2))
// Only plain text, as a synthetic paste carries it.
export const clipboard = text => ({getData:type => type==='text/plain' ? text : ''})
