// Read-only, synthetic model audit. References and limitations: docs/clinical_changes_2026-12-13.md.
// Run with node scripts/audit-clinical-models.mjs. This is not a clinical pass/fail test.
import { AVAILABLE_MODELS, getPKParameters } from '../src/lib/drugs.js';
import { processEvents, simulateConcentration } from '../src/lib/solver.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8').replaceAll('\r\n','\n');
import { getBestModel } from '../src/lib/therapeuticReferences.js';
const get = (drug, model, age=35, weight=70, height=170, gender='male') =>
  getPKParameters(drug, model, { age, weight, height, gender });
const pk = p => [p.V1,p.V2,p.V3,p.Cl,p.Q2,p.Q3];
const count = p => [p.V1,p.V2,p.V3].filter(v => v > 0).length;
const impulse = (drug, params) => {
  // Linear input, arbitrary normalization. Only ratios of Cp for the SAME drug are compared.
  const events = processEvents([{id:'unit',type:'bolus',amount:1,time:0,drug}],30);
  return simulateConcentration(events,params,30,drug);
};
const ratio = (drug, numerator, denominator) => {
  const a = impulse(drug,numerator);
  const b = impulse(drug,denominator);
  return Object.fromEntries([0,1,5,30].map(t=>[t+'min',a[t].cp/b[t].cp]));
};
const hm = (age,weight=70) => get('Hydromorphone','Jeleazcov (2014) Adult',age,weight);
const remi = get('Remifentanil','Rigby-Jones (Pediatric)',1,10.5,75);
const prop = get('Propofol','Eleveld (2018) General-purpose');
const comparisons = [];
function compare(label,actual,reference) {
  comparisons.push({label,actual,reference,relativeDifferencePct:reference.map((v,i)=>
    v === 0 ? null : 100*(actual[i]/v-1))});
}
compare('Bae 70 kg',pk(get('Fentanyl','Bae (2020) Adult')),[10.1,26.5,206,.704,2.38,1.49]);
compare('Ginsberg Table 2 at 6.4 yr and 19.8 kg',pk(get('Fentanyl','Ginsberg (Pediatric)',6.4,19.8)),[5.8,34.4,0,.35,.82,0]);
compare('Ginsberg: compartment count',[count(get('Fentanyl','Ginsberg (Pediatric)',10,30,138))],[2]);
compare('Rigby-Jones 10.5 kg',pk(remi),[.0917*10.5,.141*10.5,0,.0683*10.5,.080*10.5,0]);
compare('Jeleazcov 67 y 70 kg',pk(hm(67)),[3.35,13.9,145,1.01,1.47,1.41]);
compare('Jeleazcov: CL reduction % from age 40 to 80',[100*(1-hm(80).Cl/hm(40).Cl)],[43]);
compare('Balyan 70 kg',pk(get('Hydromorphone','Balyan (2020) Pediatric',16)),[33,146,0,.748,1.57,0]);
compare('Ward standardized to 70 kg',pk(get('Methadone','Standard (Adult)')),[21.5,75.1,484,9.45/60,325/60,136/60]);
compare('Gepts log means',pk(get('Sufentanil','Gepts (1995) Adult')),[14.3,63.1,261.6,.92,1.55,.33]);
// CL remains provisional. The audit compares only unambiguous terms.
const picu = get('Sufentanil','Bartkowska-Sniatkowska (2016) PICU');
compare('Bartkowska 70 kg: V1, V2, Q2 only',[picu.V1,picu.V2,picu.Q2],[7.90,481,38.3/60]);
compare('Propofol: corrected no-coagent reference, 35 y 70 kg 170 cm male',
  [...pk(prop),prop.ke0],[6.28,25.5,273,1.79,1.83,1.11,.146]);
compare('Remimazolam: reference coefficients',pk(get('Remimazolam','Eleveld (2025) Adult')),[4.30730,12.2994,18.6411,1.11977,1.45260,.297838]);
compare('Hannivoort 70 kg',pk(get('Dexmedetomidine','Hannivoort (2015) Adult')),[1.78,30.3,52,.686,2.98,.602]);
const halfLifeMin = p => Math.LN2 / p.ke0;
const morphine = get('Morphine','Mazoit (2007) Adult');
const transitions = [];
for (const [boundary,weight,height] of [[12,40,150],[1,9,75]]) {
  for (const drug of Object.keys(AVAILABLE_MODELS)) {
    const young = getBestModel(drug,boundary-.01);
    const older = getBestModel(drug,boundary);
    if (young === older) continue;
    const a = get(drug,young,boundary-.01,weight,height);
    const b = get(drug,older,boundary,weight,height);
    transitions.push({drug,boundary,young,older,V1_before:a.V1,V1_after:b.V1,Cp_after_over_before:ratio(drug,b,a)});
  }
}
const summary = {
  scope:'Synthetic implementation checks only. Values are not patient observations or dosing targets.',
  sourceSha256:Object.fromEntries(['App.jsx','lib/drugs.js','lib/solver.js','lib/alerts.js','lib/therapeuticReferences.js'].map(name=>
    [name,createHash('sha256').update(source(name)).digest('hex')])),
  drugCount:Object.keys(AVAILABLE_MODELS).length, modelCount:Object.values(AVAILABLE_MODELS).flat().length,
  order:'Unless stated otherwise: V1,V2,V3 (L), CL,Q2,Q3 (L/min), optional ke0 (1/min); null means undefined relative difference',
  comparisons, transitions,
  halfLifeMin:{hydromorphone:halfLifeMin(hm(67)),morphine:halfLifeMin(morphine)},
  hydromorphoneV1age40and80:[hm(40).V1,hm(80).V1],
  propofolCpOverCorrectedReference:ratio('Propofol',prop,{V1:6.28,V2:25.5,V3:273,Cl:1.79,Q2:1.83,Q3:1.11,ke0:.146}),
};
console.log(JSON.stringify(summary,(_,v)=>typeof v==='number'?Number(v.toFixed(7)):v,2));
