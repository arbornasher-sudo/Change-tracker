import test from 'node:test'
import assert from 'node:assert/strict'
import { intervalKey, estimateTokens, planSummary, privacyKinds, pauseReason, buildRefinement, createRunLog,
  MAX_REFINEMENTS, DEFAULT_MAX_REQUESTS, REQUEST_LIMITS, HIGH_TOKEN_WARN, REQUEST_TIMEOUT_MS } from '../../ai-agent.js'

test('token estimates round up from four characters per token',() => {
  assert.equal(estimateTokens(''),0)
  assert.equal(estimateTokens('abcd'),1)
  assert.equal(estimateTokens('abcde'),2)
  const plan = planSummary([{outgoing:'abcd'},{outgoing:'x'.repeat(HIGH_TOKEN_WARN*4)},{outgoing:''}],'ab')
  assert.deepEqual(plan,{count:3,estNoteTokens:1+HIGH_TOKEN_WARN,estTotalTokens:1+HIGH_TOKEN_WARN+3,oversized:[2]})
})

test('privacyKinds names the kinds of direct identifiers, never the text that matched',() => {
  const found = {}
  for (const [text,kind] of [
    ['Email example@example.org','email address'],['Call 555-123-4567','phone number'],['(555) 123 4567','phone number'],
    ['SSN 123-45-6789','SSN'],['MRN 1234567','record number'],['Medical record number: 481516','record number'],
    ['DOB 01/02/2003','birth date'],['Date of birth: 1/2/2003','birth date'],['See https://example.org/a','web link'],
  ]) found[kind] ??= privacyKinds(text)
  assert.deepEqual(found,{
    'email address':['email address'],'phone number':['phone number'],SSN:['SSN'],'record number':['record number'],
    'birth date':['birth date'],'web link':['web link']})
  // Ordinary clinical text has none of them. Times, doses, small numbers and initials are not identifiers.
  for (const text of ['No acute events overnight. GCS 15. ICP 12 mmHg. On 5 mg metoprolol.','T 38.1 at 14:05 · CK 5200 · Echo (2024)',
    'Ampicillin 2 g q6h. Follows commands. Bed 12.','']) assert.deepEqual(privacyKinds(text),[])
  assert.deepEqual(privacyKinds('MRN 1234567 and 555-123-4567'),['phone number','record number'])
})

test('a run pauses only on an authorization or rate-limit failure',() => {
  assert.equal(pauseReason({code:'auth'}),'auth')
  assert.equal(pauseReason({code:'rate_limit'}),'rate_limit')
  assert.equal(pauseReason({code:'timeout'}),null)
  assert.equal(pauseReason(new Error('x')),null)
  assert.equal(pauseReason(undefined),null)
})

test('a refinement payload holds only the sections it may change, or nothing at all',() => {
  const source = {excluded:new Set(['x']),repeated:new Set(['r']),changes:'[-] Old line\n[+] New line'}
  const targets = [
    {key:'0',before:'Earlier text',draft:'New text',issues:['Value differs']},
    {key:'x',before:'Excluded',draft:'Excluded',issues:['Value differs']},
    {key:'r',before:'Repeated',draft:'Repeated',issues:['Value differs']},
    {key:intervalKey,before:'',draft:'Omitted',issues:['Missing']},
    {key:'2',before:'Earlier line',draft:'',issues:['Section did not come back']},
    null,
  ]
  const payload = buildRefinement({source,targets,only:null})
  assert.deepEqual(payload.keys,['0',intervalKey,'2'])
  assert.ok(payload.text.includes('[0]') && payload.text.includes('ORIGINAL:\nEarlier text') && payload.text.includes('CHECKS TO RESOLVE:\n- Value differs'))
  // A section without earlier text, and one that came back empty, say so in place of text.
  assert.ok(payload.text.includes('ORIGINAL:\n(none)') && payload.text.includes('CURRENT DRAFT:\n(omitted in previous reply)'))
  assert.ok(payload.text.includes(source.changes),'a refinement that touches interval history also sends the recent changes')
  assert.ok(!payload.text.includes('Excluded') && !payload.text.includes('Repeated'))
  assert.equal(payload.estTokens,estimateTokens(payload.text))
  // One flagged section alone sends no changes unless interval history is among them.
  assert.equal(buildRefinement({source,targets:[targets[0]],only:null}).text.includes(source.changes),false)
  assert.equal(buildRefinement({source,targets:[targets[0]],only:'0'}).text.includes(source.changes),true)
  // Nothing to refine gives no payload, so no request is made.
  assert.equal(buildRefinement({source,targets:[targets[1],targets[2],targets[5],null],only:null}),null)
  assert.equal(buildRefinement({source,targets:[],only:null}),null)
})

test('the run log keeps only allowlisted primitive facts, with no note text or labels',() => {
  const log = createRunLog()
  log.record({note:2,phase:'send',status:'ok',durationMs:1200,inputTokens:300,outputTokens:45,provider:'anthropic',
    text:'Fictional note text',label:'Bed 04 · Fictional',bed:'04',instructions:'secret',key:'sk-fictional',
    reply:{sections:{Neuro:'Fictional'}},issues:[{value:'12 mg'}],tokens:NaN,httpStatus:200,errorCode:null})
  log.record({note:3,status:'error',phase:'send',httpStatus:429,errorCode:'rate_limit'})
  log.record({note:4,status:'paused',phase:'refine'})
  log.record({note:5,status:'ok',phase:'refine',inputTokens:100,outputTokens:20,durationMs:800})
  const [first] = log.events
  assert.deepEqual(Object.keys(first).sort(),['at','durationMs','httpStatus','inputTokens','note','outputTokens','phase','provider','status'])
  assert.equal(first.note,2)
  assert.equal(first.errorCode,undefined)
  const written = log.toJSON()
  for (const word of ['Fictional','secret','sk-','Bed 04','12 mg','Neuro','NaN','instructions','label','reply']) assert.equal(written.includes(word),false,word)
  assert.equal(JSON.parse(written).redacted,true)
  assert.deepEqual(log.totals(),{completed:2,failed:1,paused:1,stopped:0,refinements:1,inputTokens:400,outputTokens:65,totalDurationMs:2000})
})

test('the guardrail constants keep refinement to one pass and bound the request budget',() => {
  assert.equal(MAX_REFINEMENTS,1)
  assert.ok(REQUEST_LIMITS.includes(DEFAULT_MAX_REQUESTS))
  assert.deepEqual([...REQUEST_LIMITS],[...REQUEST_LIMITS].sort((a,b) => a-b))
  assert.ok(REQUEST_TIMEOUT_MS>0 && REQUEST_TIMEOUT_MS<=120000)
})
