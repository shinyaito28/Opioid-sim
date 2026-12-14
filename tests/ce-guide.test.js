import test from 'node:test';
import assert from 'node:assert/strict';
import {ceGuide,formatCe,ceContext} from '../src/lib/ceGuide.js';
import {getPKParameters,DRUG_DISPLAY,AVAILABLE_MODELS} from '../src/lib/drugs.js';
import {processEvents,simulateConcentration} from '../src/lib/solver.js';

const points=[{time:-1,ce:7},{time:0,ce:2,edge:'before'},{time:0,ce:2,edge:'after'},
  {time:1,ce:3},{time:2,ce:3},{time:2.5,ce:1}];
const range={start:0,end:2.5};
test('Ce guide tracks only visible samples and selects the post-bolus record',()=>{
  const guide=ceGuide(points,range,0);
  assert.equal(guide.current.edge,'after');
  assert.equal(guide.peak.time,1);
  assert.equal(guide.marker.ce,3);
  assert.equal(ceGuide(points,range,0,'now').marker.time,0);
  assert.equal(ceGuide(points,range,0,2.45).marker.time,2.5);
  assert.equal(ceGuide(points,range,0,0).marker.edge,'after');
});
test('Ce guide never substitutes another time or a plasma value for missing Ce',()=>{
  assert.equal(ceGuide(points,range,3).current,null);
  assert.equal(ceGuide(points,range,-1).nowVisible,false);
  assert.equal(ceGuide(points,range,-1,'now').mode,'peak');
  assert.equal(ceGuide(points,range,1,4).mode,'peak');
  assert.equal(ceGuide([{time:1,cp:20,ce:null}],range,1),null);
  assert.equal(ceGuide([{time:1,cp:10,ce:0}],range,1).peak,null);
  assert.equal(formatCe(null),'—');
  assert.equal(formatCe(0),'0');
  assert.equal(formatCe(.00001),'<0.001');
});
test('Each active model uses its own display units and actual calculated Ce, or Cp only',()=>{
  for(const [drug,models] of Object.entries(AVAILABLE_MODELS))for(const model of models) {
    const params=getPKParameters(drug,model,{age:35,gender:'male',height:170,weight:70});
    const events=processEvents([{time:0,amount:1,type:'bolus',drug,id:'a'}],30);
    const sim=simulateConcentration(events,params,30,drug,-1,true);
    const display=DRUG_DISPLAY[drug];
    const points=sim.map(p=>({...p,ce:p.ce===null?null:p.ce/display.divisor}));
    const g=ceGuide(points,{start:0,end:30},1);
    if(['Ketamine','Dexmedetomidine'].includes(drug))assert.equal(g,null);
    else {
      assert.ok(g.peak.ce>0);
      const divisor=['Propofol','Remimazolam'].includes(drug)?1000:1;
      assert.equal(g.current.ce,sim.find(p=>p.time===1).ce/divisor);
      assert.equal(g.peak.ce,Math.max(...sim.map(p=>p.ce))/divisor);
    }
  }
});
test('endpoint labels change only where an alternative delay is applied',()=>{
  assert.equal(ceContext('Hydromorphone','Jeleazcov (2014) Adult','heat'),'ceHeat');
  assert.equal(ceContext('Hydromorphone','Balyan (2020) Pediatric','heat'),'ceAssumed');
  assert.equal(ceContext('Morphine','Mazoit (2007) Adult','ventilation'),'ceVentilation');
  assert.equal(ceContext('Fentanyl','Bae (2020) Adult','ventilation'),'ceBorrowed');
});

test('minute trend excludes future inputs and compares rounded displayed values',()=>{
  assert.equal(ceGuide(points,range,1).trend,'ceRising');
  assert.equal(ceGuide(points,range,2).trend,null);
  assert.equal(ceGuide(points,range,0).trend,'ceFalling');
  assert.equal(ceGuide(points,range,3).trend,null);
});
