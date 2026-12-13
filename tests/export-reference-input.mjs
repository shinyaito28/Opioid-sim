import fs from 'node:fs';
import { getPKParameters } from '../src/lib/drugs.js';
const models={Fentanyl:'Bae (2020) Adult',Hydromorphone:'Jeleazcov (2014) Adult',Morphine:'Mazoit (2007) Adult',Propofol:'Eleveld (2018) General-purpose'};
const cases=[];
const samples = Object.entries(models).flatMap(([drug,model])=>[
 {age:18,weight:35,height:150,gender:'female'},
 {age:35,weight:70,height:170,gender:'male'},
 {age:80,weight:100,height:180,gender:'female'},
].map(patient=>({drug,model,patient})));
for (const [drug,model,age,weight] of [
 ['Fentanyl','Ginsberg (Pediatric)',10,30],
 ['Fentanyl','Ginsberg (Pediatric)',0,3],
 ['Remifentanil','Rigby-Jones (Pediatric)',1,10.5],
 ['Remifentanil','Minto (Adult)',40,70],
 ['Morphine','Bouwmeester (2004) Pediatric',1,9],
 ['Sufentanil','Gepts (1995) Adult',55,75],
 ['Sufentanil','Bartkowska-Sniatkowska (2016) PICU',6,20],
 ['Remimazolam','Eleveld (2025) Adult',60,55],
]) samples.push({drug,model,patient:{age,weight,height:age<12?90:170,gender:'female'}});
for (const {drug,model,patient} of samples) {
 const dose=drug==='Fentanyl'?100:drug==='Morphine'?5:drug==='Hydromorphone'?.5:100;
 cases.push({drug,model,patient,params:getPKParameters(drug,model,patient),duration:30.5,
  events:[{id:'a',drug,type:'bolus',time:0,amount:dose},
    {id:'b',drug,type:'infusion',time:2.5,rate:dose*2,duration:10.25,isInfinite:false},
    {id:'c',drug,type:'bolus',time:8.1,amount:dose/2},
    {id:'d',drug,type:'infusion',time:10.2,rate:dose,duration:5,isInfinite:false}]});
}
fs.writeFileSync(new URL('./reference-input.json',import.meta.url),JSON.stringify(cases,null,2));
