import test from 'node:test';
import assert from 'node:assert/strict';
import {ceReference,customCeBand} from '../src/lib/ceReference.js';
import {DRUG_LIST,AVAILABLE_MODELS} from '../src/lib/drugs.js';

test('adult literature overlays are available and marked across pediatric ages and models',()=>{
  for(const drug of ['Fentanyl','Morphine','Hydromorphone'])for(const model of AVAILABLE_MODELS[drug]){
    for(const age of [0,0.5,10,12,17.99,18,50]){
      const ref=ceReference(drug,model,{age},'legacy');
      assert.equal(ref.extrapolated,age<18);
      assert.ok(ref.study);
      assert.ok(ref.url);
      if(drug==='Fentanyl')assert.deepEqual(ref.study,{label:'bandExtubation',lower:1.2,upper:2});
    }
  }
});

test('Olofsen Table 2 endpoints switch independently of the model and never rescale for weight',()=>{
  for(const [drug,heat,vent] of [['Hydromorphone',[3.4,5.5],[2.8,4]],['Morphine',[35.8,60.7],[7,10.6]]]){
    for(const model of AVAILABLE_MODELS[drug]){
      for(const patient of [{age:0,weight:3},{age:10,weight:30},{age:50,weight:70}]) {
        const reference=(delay,endpoint)=>ceReference(drug,model,patient,delay,endpoint);
        const hasDelay=/Mazoit|Jeleazcov/.test(model);
        assert.equal(reference('legacy').endpoint,'ventilation');
        assert.equal(reference('heat').endpoint,hasDelay?'heat':'ventilation');
        assert.equal(reference('heat','heat').note,hasDelay?'bandIqrNote':'bandIndependent');
        assert.equal(reference('heat','ventilation').note,'bandIndependent');
        assert.equal(reference('legacy','heat').note,'bandIndependent');
        assert.deepEqual(reference('ventilation','heat').study,{lower:heat[0],upper:heat[1],label:'bandHeat'});
        assert.deepEqual(reference('heat','ventilation').study,{lower:vent[0],upper:vent[1],label:'bandVentilation'});
      }
    }
  }
});

test('other models never infer a range from plasma, index denominators or illustrative values',()=>{
  for(const drug of DRUG_LIST.filter(d=>!['Fentanyl','Hydromorphone','Morphine'].includes(d)))
    for(const model of AVAILABLE_MODELS[drug])assert.equal(ceReference(drug,model,{age:48},'heat').study,undefined);
});

test('manual limits are in chart units, reject reversed, partial or missing numbers',()=>{
  assert.deepEqual(customCeBand({lower:'.025',upper:'0.16'}),{lower:.025,upper:.16,label:'bandManual'});
  assert.equal(customCeBand({lower:'0',upper:'0.000001'}).upper,.000001);
  for(const lower of ['-1','1','2','',NaN,' ','1mg','+0','5e-1','0x0','.','0.0000001'])
    assert.equal(customCeBand({lower,upper:'1'}),null);
  assert.equal(customCeBand({lower:'0',upper:'Infinity'}),null);
});
