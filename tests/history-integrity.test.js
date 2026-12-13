import test from 'node:test';
import assert from 'node:assert/strict';
import { startInfusion, applyInfusionAction, pumpAtReference, infusionGroups, eventsForCalculation } from '../src/lib/workflow.js';
import { scheduleEvent } from '../src/lib/schedule.js';
import { validateSnapshot, CALCULATION_VERSION } from '../src/lib/state.js';
import { convertRateInput } from '../src/lib/display.js';
import { DRUG_UNITS, convertToStandardUnit } from '../src/lib/drugs.js';

const begin = {
  id:'a', type:'infusion', drug:'Fentanyl', entryStatus:'administered',
  time:0, rate:60, duration:45, isInfinite:false
};
const snapshot = {
  patient:{age:35,weight:70,height:170,gender:'male'},
  drug:begin.drug, simDuration:120, events:[begin]
};
const change = { ...begin, id:'b', time:10, rate:120, isInfinite:true, entryStatus:'planned' };
const conflict = e => e.code === 'PUMP_TIME_CONFLICT';

test('same-time pump actions never replace a recorded start, even with plans excluded', () => {
  const original = startInfusion([], begin);
  const copy = structuredClone(original);
  for (const kind of ['stop','restart','change']) {
    assert.throws(() => applyInfusionAction(original,'a',kind,{...change,time:0}), conflict);
  }
  assert.deepEqual(eventsForCalculation(original,false), copy);
});

test('moving onto another record rejects the edit but the same ID remains editable', () => {
  const events = applyInfusionAction(startInfusion([],begin),'a','change',change);
  const plan = events.find(e => e.id === 'b');
  assert.throws(() => scheduleEvent(events,{...plan,time:0},true), conflict);
  const edited = scheduleEvent(events,{...plan,rate:90},true);
  assert.deepEqual(edited.map(e=>e.id), ['a','b']);
  assert.equal(edited[1].rate,90);
});

test('a missed change cannot supply the actual rate, stop time or restart defaults', () => {
  const events = applyInfusionAction(startInfusion([],begin),'a','change',change);
  const [group] = infusionGroups(events);
  const actual = pumpAtReference(group,15);
  assert.equal(actual.source.rate,60);
  assert.equal(actual.current.duration,45);
  assert.equal(pumpAtReference(group,45).status,'entryStopped');
  assert.equal(pumpAtReference(group,45).source.id,'a');
  assert.equal(pumpAtReference(group,-1).source,null);
  const [plans] = infusionGroups(startInfusion([],change));
  assert.equal(pumpAtReference(plans,20).status,'entryNotStarted');
  assert.equal(pumpAtReference(plans,20).source,null);
});

test('saved pump conflicts and non-boolean flags fail validation before rendering', () => {
  const [first] = startInfusion([],begin);
  assert.throws(()=>validateSnapshot({...snapshot,events:[first,{...first,id:'b'}]}));
  for (const flag of ['isInfinite','parallel']) {
    assert.throws(()=>validateSnapshot({...snapshot,events:[{...first,[flag]:'false'}]}));
  }
  assert.doesNotThrow(()=>validateSnapshot({...snapshot,events:startInfusion([first],{...begin,id:'b'},true)}));
});

test('a null comparison point cannot crash the current chart, older traces remain loadable', () => {
  const trace = {id:1, name:'test', color:'blue', data:[null], drug:begin.drug};
  assert.doesNotThrow(()=>validateSnapshot({...snapshot,savedTraces:[trace]}));
  assert.throws(()=>validateSnapshot({...snapshot,savedTraces:[{...trace,calculationVersion:CALCULATION_VERSION}]}));
});

test('all pairs of displayed infusion units preserve the absolute rate', () => {
  for (const [drug,units] of Object.entries(DRUG_UNITS)) {
    for (const from of units) for (const to of units) {
      const rate = convertRateInput('1.2345',from,to,37,drug);
      const expected = convertToStandardUnit(1.2345,from,37,drug);
      const saved = convertToStandardUnit(rate,to,37,drug);
      assert.ok(Math.abs(saved/expected-1)<1e-10, drug+' '+from+' → '+to);
      assert.equal(convertRateInput('',from,to,37,drug),'');
    }
  }
});
