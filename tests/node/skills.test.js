import test from 'node:test'
import assert from 'node:assert/strict'
import { readSkills, mergeSkills, parseSkillFile, skillResults, skillLimit } from '../../skills.js'

const skill = (over={}) => ({id:'s1',name:'Condense',instructions:'Be brief and keep every value.',result:'sections',updated:5,...over})

test('readSkills keeps readable skills, copies known fields and counts the damaged ones',() => {
  const {skills,damaged} = readSkills([skill(),skill({id:'s2',name:' Add ',result:'text',updated:'x'}),skill({name:''}),
    skill({instructions:'   '}),skill({result:'pages'}),skill({id:'x'.repeat(101)}),skill({instructions:'x'.repeat(skillLimit+1)}),null])
  assert.deepEqual(skills,[skill(),{id:'s2',name:'Add',instructions:'Be brief and keep every value.',result:'text',updated:0}])
  assert.equal(damaged,6)
  assert.deepEqual(readSkills([]),{skills:[],damaged:0})
  // Anything that is not a list is one unreadable entry, and never blocks the notes beside it.
  assert.deepEqual(readSkills('x'),{skills:[],damaged:1})
  assert.deepEqual(readSkills(),{skills:[],damaged:0})
  assert.deepEqual(skillResults,{text:'Writes new text',sections:'Updates sections'})
})

test('mergeSkills adds what is missing and keeps both versions of a diverged skill',() => {
  const here = [skill()]
  const added = mergeSkills(here,[skill(),skill({id:'s2',name:'Brief',instructions:'Other wording.'}),
    skill({id:'s1',name:'Condense',instructions:'A third wording.'}),skill({name:'condense',instructions:'A fourth wording.'})])
  assert.equal(added.length,4)
  // The same instructions and result are already here.
  assert.deepEqual(added[0],skill())
  assert.equal(added[1].name,'Brief')
  // The same ID with other instructions arrives with a new one, and a taken name is numbered.
  assert.notEqual(added[2].id,'s1')
  assert.equal(added[2].name,'Condense (2)')
  assert.equal(added[3].name,'condense (3)')
  assert.equal(mergeSkills([],[]).length,0)
})

test('a SKILL.md or text file gives a draft from its written instructions only',() => {
  const named = parseSkillFile('---\nname: "Shorter notes"\n---\nKeep every dose.\nUse plain text.','SKILL.md')
  assert.deepEqual(named,{name:'Shorter notes',instructions:'Keep every dose.\nUse plain text.',warnings:[]})
  assert.equal(parseSkillFile('# Interval summaries\n\nBe exact.\n').name,'Interval summaries')
  assert.equal(parseSkillFile('Be exact.','my-skill.txt').name,'My skill')
  assert.equal(parseSkillFile('Be exact.','notes.md').instructions,'Be exact.')
  assert.equal(parseSkillFile('Be exact.\r\n\r\nKeep units.\r\n').instructions,'Be exact.\n\nKeep units.')
  assert.throws(() => parseSkillFile('','x.txt'),/no instructions/)
  assert.throws(() => parseSkillFile('words\u0000more','x.txt'),/not a text file/)
  assert.throws(() => parseSkillFile('PK\u0003\u0004'+'x'.repeat(20),'skill.zip'),/not a text file/)
  // Scripts, files and documents an imported skill names are called out, and never followed.
  const flagged = parseSkillFile('Read scripts/run.py and references/guide.md. Open the [guide](assets/guide.md). Make a .docx and an .xlsx.\n```python\nprint(1)\n```','x.md')
  assert.equal(flagged.warnings.length,2)
  assert.deepEqual(parseSkillFile('Summarize.\n').warnings,[])
  // Only the first line of the front matter names the skill. Nothing in it is run or loaded.
  assert.equal(parseSkillFile('---\nname: First\nname: Second\n---\nBe brief.','x.md').name,'First')
  assert.equal(parseSkillFile('---\nname: A very long name\n---\nBe brief.','x.md').name,'A very long name')
})
