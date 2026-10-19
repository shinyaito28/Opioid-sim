import test from 'node:test';
import assert from 'node:assert/strict';
import {rangeForEvent} from '../src/lib/graphFit.js';
import {graphSampleStart} from '../src/lib/graphContext.js';
import {getPKParameters} from '../src/lib/drugs.js';
import {resolveModel} from '../src/lib/modelSelection.js';
import {processEvents,simulateConcentration} from '../src/lib/solver.js';
import {createUndoHistory} from '../src/lib/undo.js';
import {editCondition,upsertCondition} from '../src/lib/simpleInput.js';
import {convertToStandardUnit} from '../src/lib/drugs.js';

test('a new drug dose beyond a manual horizon extends the view and produces nonzero Cp/Ce',()=>{
  const patient={age:10,weight:30,height:138,gender:'male'},range={start:0,end:30};
  const events=[{id:'hydro',drug:'Hydromorphone',type:'bolus',time:0,amount:.5},
    {id:'fentanyl',drug:'Fentanyl',type:'bolus',time:60,amount:50}];
  const original=structuredClone(events),fentanyl=events.filter(e=>e.drug==='Fentanyl');
  const params=getPKParameters('Fentanyl',resolveModel('Fentanyl',patient.age),patient);
  const solve=r=>simulateConcentration(processEvents(fentanyl,r.end),params,r.end,'Fentanyl',graphSampleStart(r,events),true);
  assert(solve(range).every(p=>p.cp===0&&p.ce===0));
  const expanded=rangeForEvent(range,60,true);assert.deepEqual(expanded,{start:0,end:90});
  const data=solve(expanded);assert(data.some(p=>p.cp>0));assert(data.some(p=>p.ce>0));
  // Extending the display horizon must retain established concentrations.
  for(const point of solve(range).filter(p=>p.time>=0))assert.deepEqual(data.find(p=>p.time===point.time&&p.edge===point.edge),point);
  assert.deepEqual(events,original);
});

test('manual bounds survive in-view entries; earlier and end-boundary entries become visible',()=>{
  const range={start:60,end:120};
  assert.deepEqual(rangeForEvent(range,80,true),range);
  assert.deepEqual(rangeForEvent(range,60,true),range);
  assert.deepEqual(rangeForEvent(range,0,true),{start:0,end:120});
  assert.deepEqual(rangeForEvent(range,120,true),{start:60,end:150});
  assert.deepEqual(range,{start:60,end:120});
});

test('automatic forecast and supported time limits remain intact',()=>{
  assert.deepEqual(rangeForEvent({start:0,end:120},110,false),{start:0,end:140});
  assert.deepEqual(rangeForEvent({start:0,end:120},-1440,true),{start:-1440,end:120});
  assert.deepEqual(rangeForEvent({start:0,end:120},1430,true),{start:0,end:1440});
  assert.deepEqual(rangeForEvent({start:0,end:1440},1440,true),{start:0,end:1440});
});

test('dose and expanded bounds share one undo step without changing models or the case clock',()=>{
  const initial={events:[],plotStart:0,simDuration:30,manualRange:true,drug:'Fentanyl',
    modelByDrug:{Fentanyl:'Shafer (Adult)',Hydromorphone:'Balyan (2020) Pediatric'},simSettings:{startTime:'23:00',clockStartDate:'2026-10-19'}};
  const history=createUndoHistory(initial),range=rangeForEvent({start:0,end:30},60,true);
  const next={...initial,events:[{id:'f',drug:'Fentanyl',type:'bolus',time:60,amount:50}],plotStart:range.start,simDuration:range.end};
  history.update(next);assert.deepEqual(history.undo(),initial);assert.deepEqual(history.redo(),next);
  assert.deepEqual(next.modelByDrug,initial.modelByDrug);assert.deepEqual(next.simSettings,initial.simSettings);
});

test('rescheduling a bolus or infusion preserves its ID, recorded dose, and other drug events',()=>{
  const other={id:'hydro',drug:'Hydromorphone',type:'bolus',time:0,amount:.5};
  for(const original of [{id:'f',drug:'Fentanyl',type:'bolus',time:10,amount:50},
    {id:'f',drug:'Fentanyl',type:'infusion',time:10,rate:60,originalRate:1,originalUnit:'mcg/kg/hr',weightAtEntry:60,duration:60,isInfinite:true}]) {
    for(const time of [-30,60,30]) {
      const before=[other,original],history=createUndoHistory({events:before,plotStart:0,simDuration:30});
      const edited=editCondition(original,{drug:'Fentanyl',type:original.type,time,value:original.amount??99,unit:'mcg/kg/hr',rateChanged:false},100,convertToStandardUnit);
      const range=rangeForEvent({start:0,end:30},time,true),events=upsertCondition(before,edited);
      const next={events,plotStart:range.start,simDuration:range.end};history.update(next,'edit');
      const saved=events.find(e=>e.id==='f');assert.equal(saved.time,time);assert.equal(saved.id,original.id);
      if(original.type==='bolus')assert.equal(saved.amount,original.amount);
      else for(const key of ['rate','originalRate','originalUnit','weightAtEntry'])assert.equal(saved[key],original[key]);
      assert.deepEqual(events.find(e=>e.id==='hydro'),other);
      assert(range.start<=time);assert(range.end>time);
      assert.deepEqual(history.undo(),{events:before,plotStart:0,simDuration:30});assert.deepEqual(history.redo(),next);
    }
  }
});
