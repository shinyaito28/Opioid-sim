import test from 'node:test';
import assert from 'node:assert/strict';
import { getBestModel, describeModel } from '../src/lib/therapeuticReferences.js';
import { AVAILABLE_MODELS, getPKParameters } from '../src/lib/drugs.js';
import { processEvents, simulateConcentration } from '../src/lib/solver.js';
import { validateSnapshot, DEFAULT_PK_OPTIONS } from '../src/lib/state.js';

const patient = { age:35, weight:70, height:170, gender:'male' };
const close = (x,y,tol=1e-10) => assert.ok(Math.abs(x-y)<tol,[x,y].join(' vs '));
const pk = (drug, overrides={}, options={}) => {
  const p = {...patient,...overrides};
  return getPKParameters(drug,getBestModel(drug,p.age),p,options);
};

test('all 20 choices have notes and remain calculable, including extrapolations',()=>{
  assert.equal(Object.values(AVAILABLE_MODELS).flat().length,20);
  for (const [drug,models] of Object.entries(AVAILABLE_MODELS)) {
    for (const model of models) {
      const info=describeModel(drug,model,patient);
      assert.ok(info.note && describeModel(drug,model,patient,true).note !== info.note);
      const params=getPKParameters(drug,model,patient);
      const data=simulateConcentration(processEvents([{drug,id:'a',type:'bolus',amount:1,time:0}],5),params,5,drug);
      assert.ok(data[5].cp>0);
    }
    for(const age of [0,0.99,1,3,10,11.99,12,18,40,81]) {
      assert.ok(models.includes(getBestModel(drug,age)));
      assert.ok(pk(drug,{age}).V1>0);
    }
  }
});

test('automatic selection and warning do not override each other',()=>{
  const info=(d,age,weight=40)=>describeModel(d,getBestModel(d,age),{...patient,age,weight});
  assert.match(info('Morphine',.99).name,/Anand/);
  assert.match(info('Morphine',1).name,/Bouwmeester/);
  assert.equal(info('Morphine',11.99).flag,'outsideStudy');
  assert.match(info('Morphine',12).name,/Mazoit/);
  assert.equal(info('Hydromorphone',11,22).weightFlag,true);
  assert.equal(info('Hydromorphone',11,23).flag,null);
  assert.equal(info('Hydromorphone',12).ageFlag,true);
  assert.equal(info('Remifentanil',10).ageFlag,true);
  assert.equal(info('Methadone',35).name,'Ward (2014)');
});

test('Ginsberg Table 2 covariates and explicit fallback when volumes are nonpositive',()=>{
  const p=pk('Fentanyl',{age:6.4,weight:19.8});
  assert.deepEqual([p.V1,p.V2,p.V3,p.Cl,p.Q2,p.Q3],[5.8,34.4,0,.35,.82,0]);
  const name=getBestModel('Fentanyl',1);
  for (const [age,weight] of [[0,9],[2,5]]) {
    assert.equal(describeModel('Fentanyl',name,{age,weight}).flag,'weightFallback');
    const q=pk('Fentanyl',{age,weight});
    close(q.V1,.32*weight);close(q.V2,1.49*weight);close(q.Cl,.019*weight);close(q.Q2,.036*weight);
  }
  assert.equal(describeModel('Fentanyl',name,{age:8,weight:30},false,true).durationFlag,true);
});

test('Rigby-Jones, Bouwmeester and sufentanil anchors use L and minutes',()=>{
  const p=pk('Remifentanil',{age:1,weight:10.5});
  close(p.V1,.96285);close(p.V2,1.4805);close(p.Cl,.71715);close(p.Q2,.84);
  assert.equal(p.V3+p.Q3,0);
  const m=age=>getPKParameters('Morphine','Bouwmeester (2004) Pediatric',{...patient,age});
  close(m(0).V1,83);close(m(26/365.25).V1,109.5);
  close(m(0).Cl*60,14.53);close(m(88.3/365.25).Cl*60,(14.53+71.05)/2);
  const s=pk('Sufentanil',{age:9});
  close(s.V2,481);close(s.Cl*60,45.3);close(s.Q2*60,38.3);
  close(pk('Sufentanil').Q3,.33);
});

test('Jeleazcov S1 age and linear weight coefficients',()=>{
  const a=pk('Hydromorphone',{age:40}), b=pk('Hydromorphone',{age:80});
  close(1-b.Cl/a.Cl,.43,.005);close(a.V1,3.35*1.756);close(b.V1,3.35*.636);
  const p=pk('Hydromorphone',{age:67,weight:35});
  close(p.Cl,.505);close(p.Q2,.735);close(p.Q3,.705);
});

test('Eleveld propofol reference uses no coagent, and coagent is explicit',()=>{
  const a=pk('Propofol'), b=pk('Propofol',{}, {opioidCoadmin:true});
  close(a.V3,273);close(a.Cl,1.79);close(a.Q2,1.83,.001);close(a.Q3,1.11);
  close(b.Cl/a.Cl,Math.exp(-.00286*35));close(b.V3/a.V3,Math.exp(-.0138*35));
  const female=pk('Propofol',{age:1,weight:10,height:75,gender:'female'});
  assert.ok(female.V3>0);
  assert.notEqual(female.V3,pk('Propofol',{age:1,weight:10,height:75}).V3);
});

test('Eleveld remimazolam V3, CL and Q3 follow covariates, MOAA/S delay',()=>{
  const p=pk('Remimazolam',{age:65,gender:'female'}, {opioidCoadmin:true});
  close(p.V3,18.6411*Math.exp(.00730817*30+.287037));
  close(p.Cl,1.11977*Math.exp(.162802-.13934));
  close(p.Q3,.297838*(p.V3/18.6411)**.75);
  close(p.ke0,.298269);
});

test('endpoint sensitivity only replaces adult Ce delay',()=>{
  for(const [drug,heat,ventilation] of [['Hydromorphone',45,132],['Morphine',42.6,282]]) {
    for(const [delay,minutes] of Object.entries({heat,ventilation})) {
      const p=pk(drug,{}, {delay});
      close(Math.LN2/p.ke0,minutes);
      assert.deepEqual(p,{...pk(drug),ke0:p.ke0});
      assert.deepEqual(pk(drug,{age:5},{delay}),pk(drug,{age:5}));
    }
  }
});

test('saved calculation conditions round trip and invalid settings fail closed',()=>{
  const d={schemaVersion:5,drug:'Propofol',patient,simDuration:30,events:[],modelByDrug:{},pkOptions:{opioidCoadmin:true,delay:'heat'}};
  assert.deepEqual(validateSnapshot(d).pkOptions,d.pkOptions);
  for(const pkOptions of [undefined,null,{...DEFAULT_PK_OPTIONS,opioidCoadmin:'no'},{...DEFAULT_PK_OPTIONS,delay:'bogus'}])
    assert.throws(()=>validateSnapshot({...d,pkOptions}));
});
