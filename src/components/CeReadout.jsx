import {markerClock} from '../lib/doseMarkers.js';
import {ceContext,formatCe} from '../lib/ceGuide.js';

export default function CeReadout({guide,drug,model,delay,startTime,unit,select,ceOnly,toggleOnly,t}) {
  const name=t('entryDrug'+drug,{defaultValue:drug});
  if(!guide)return <p className="ce-missing" data-testid="ce-unavailable">{name} · {t('ceCpOnly')}</p>;
  const sample=(key,label,point,disabled)=>(
    <button type="button" data-testid={'ce-'+key} disabled={disabled}
      aria-pressed={!!point&&guide.mode===key} onClick={()=>select(key)} className="ce-sample">
      <span>{t(label)} {key==='now'&&guide.trend&&
        <span title={t(guide.trend)} aria-label={t(guide.trend)}>{guide.trend==='ceRising'?'↗':'↘'}</span>}</span>
      <strong>{formatCe(point?.ce)} {point&&<small>{unit}</small>}</strong>
      <span>{point?markerClock(point.time,startTime):t(key==='now'?'ceOutside':'ceNoPeak')}</span>
    </button>
  );
  return <section className="ce-readout" data-testid="ce-guide" aria-label={t('ceHeading')}>
    <div className="ce-heading">
      <b>{name} · {t('ceHeading')}</b>
      <button type="button" className="ce-only" aria-pressed={ceOnly} data-testid="ce-only"
        onClick={toggleOnly}>{t('ceOnly')}</button>
    </div>
    <div className="ce-samples">
      {sample('now','ceNow',guide.current,!guide.nowVisible)}
      {sample('peak','cePeak',guide.peak,!guide.peak)}
      <div className="ce-sample" data-testid="ce-picked" aria-live="polite">
        <span>{t('cePicked')}</span>
        {guide.mode==='picked'?<>
          <strong>{formatCe(guide.marker.ce)} <small>{unit}</small></strong>
          <span>{markerClock(guide.marker.time,startTime)}</span>
        </>:<span className="ce-prompt">{t('ceTap')}</span>}
      </div>
    </div>
    {guide.current?.ce===0&&guide.current.cp>0&&<p className="graph-axis-note" data-testid="ce-delay-note">{t('ceLag')}</p>}
    <p className="ce-caution">{t(ceContext(drug,model,delay))} {t('ceCaution')}</p>
  </section>;
}
