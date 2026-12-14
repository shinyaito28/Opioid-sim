// Work on chart points, already in the selected drug's display unit.
// Ce is continuous across a bolus. Prefer the post-event point at equal times.
export function ceGuide(points,range,now,selection=null) {
  let peak=null, current=null, picked=null, previous=null;
  const available=points.some(p=>Number.isFinite(p.ce));
  if(!available)return null;
  const requested=typeof selection==='number'&&selection>=range.start&&selection<=range.end?selection:null;
  for(const point of points) {
    if(!Number.isFinite(point.ce)||point.edge==='before')continue;
    if(Math.abs(point.time-now)<1e-9)current=point;
    if(Math.abs(point.time-(now-1))<1e-9)previous=point;
    if(point.time<range.start||point.time>range.end)continue;
    if(!peak||point.ce>peak.ce)peak=point;
    if(requested!=null&&(!picked||Math.abs(point.time-requested)<Math.abs(picked.time-requested)))picked=point;
  }
  const nowVisible=current!=null&&current.time>=range.start&&current.time<=range.end;
  // A flat zero curve has no distinct maximum to annotate.
  if(!(peak?.ce>0))peak=null;
  const mode=picked?'picked':selection==='now'&&nowVisible?'now':'peak';
  const marker=mode==='picked'?picked:mode==='now'?current:peak;
  const trend=current&&previous&&formatCe(current.ce)!==formatCe(previous.ce)
    ? (current.ce>previous.ce?'ceRising':'ceFalling') : null;
  return {current,nowVisible,peak,marker,mode,trend};
}

export function formatCe(value) {
  if(!Number.isFinite(value))return '—';
  if(value===0)return '0';
  if(value>0&&value<.001)return '<0.001';
  return String(Number(value.toPrecision(3)));
}

export function ceContext(drug,model,delay) {
  if(drug==='Fentanyl')return model.startsWith('Bae')?'ceBorrowed':'ceAssumed';
  if(drug==='Hydromorphone'||drug==='Morphine') {
    if(model.startsWith('Jeleazcov')||model.startsWith('Mazoit')) {
      if(delay==='heat')return 'ceHeat';
      if(delay==='ventilation')return 'ceVentilation';
    }
    return 'ceAssumed';
  }
  if(drug==='Remifentanil'&&model.startsWith('Minto'))return 'ceEeg';
  if(drug==='Remimazolam')return 'ceMoaa';
  if(drug==='Propofol')return 'cePropofol';
  return 'ceAssumed';
}
