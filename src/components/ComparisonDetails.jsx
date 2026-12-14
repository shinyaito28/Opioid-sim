import {useState} from 'react';
import {LineChart,Line,XAxis,YAxis,Tooltip,ResponsiveContainer} from 'recharts';
import {DRUG_CLASS,THERAPEUTIC_RANGES} from '../lib/drugs.js';
import {computeBurdenAUC} from '../lib/burden.js';
import {computeAlerts} from '../lib/alerts.js';
import ClinicalAlerts from './ClinicalAlerts';

export default function ComparisonDetails({state,data,t}) {
  const [open,setOpen]=useState(false);
  const drugs=[...new Set(state.events.map(e=>e.drug))].filter(d=>DRUG_CLASS[d]==='opioid');
  if(!drugs.length)return null;
  return <details className="advanced-panel" data-testid="index-panel" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{t('clinicalDetails')}</summary>
    {open&&<Values {...{state,data,t,drugs}}/>}
  </details>;
}

function Values({state,data,t,drugs}) {
  // Bolus edge samples differ per drug. Use the shared post-event minute grid.
  const ranges={},simByDrug=new Map();
  const rows=drugs.map(drug=>{
    const points=data.get(drug).filter(p=>p.time>=0&&p.edge!=='before'&&
      (Math.abs(p.time-Math.round(p.time))<1e-10||Math.abs(p.time-state.simDuration)<1e-10));
    simByDrug.set(drug,points);
    ranges[drug]={...THERAPEUTIC_RANGES[drug],...state.therapeuticOverrides[drug]};
    return {drug,...computeBurdenAUC(points,ranges[drug])};
  });
  const curve=simByDrug.get(drugs[0]).map(({time},i)=>{
    const r=drugs.reduce((sum,d)=>sum+simByDrug.get(d)[i].ce/ranges[d].respiratoryRisk,0);
    return {time,index:r/(1+r)};
  });
  const alerts=computeAlerts({simByDrug,ranges,activeOpioids:drugs,simDuration:state.simDuration});
  const fields=['total','therapeutic','supra'];
  if(rows.length>1)rows.push(Object.fromEntries(fields.map(k=>[k,rows.reduce((sum,r)=>sum+r[k],0)])));
  return <div className="p-2 text-xs space-y-2">
    <p>{t('clinicalScope')} {t('indexHint')}</p>
    <p>{t('bandAnalysisNote')}</p>
    <table className="w-full text-right"><thead><tr>
      <th className="text-left">Ce · ng/mL·min</th><th>AUC</th><th>{t('burdenTherapeutic')}</th><th>{t('burdenSupra')}</th>
    </tr></thead><tbody>{rows.map(row=><tr className="border-t" key={row.drug??'sum'}>
      <th className="text-left py-1">{row.drug?t('entryDrug'+row.drug):t('burdenTotal')}</th>
      {fields.map(k=><td key={k}>{Number(row[k].toPrecision(4))}</td>)}
    </tr>)}</tbody></table>
    <p>{t('burdenTooltip')}</p>
    <p>{t('respRisk')} · {drugs.map(d=>t('entryDrug'+d)+' '+ranges[d].respiratoryRisk+' ng/mL').join(' · ')}</p>
    <ResponsiveContainer width="100%" height={155}>
      <LineChart data={curve}>
        <XAxis type="number" dataKey="time" unit={t('summaryMin')} domain={[0,state.simDuration]}/>
        <YAxis domain={[0,1]} width={38}/>
        <Tooltip formatter={v=>Number(v).toFixed(3)}/>
        <Line dataKey="index" name={t('riskIndexAxis')} dot={false} isAnimationActive={false}/>
      </LineChart>
    </ResponsiveContainer>
    <ClinicalAlerts alerts={alerts} t={t}/>
  </div>;
}
