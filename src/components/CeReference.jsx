export default function CeReference({reference,band,settings,update,unit,clipped,t}) {
  const {open,manual,lower='',upper=''}=settings;
  const {study,note,citation,url,extrapolated,endpoint}=reference;
  const custom=manual||!study;
  const field=(key,value,label)=><label>{t(label)} ({unit})
    <input type="text" inputMode="decimal" data-testid={'band-'+key} value={value} autoComplete="off"
      onChange={event=>update({[key]:event.target.value})}/>
  </label>;
  return <section className={'ce-reference'+(open?' is-open':'')} aria-label={t('bandTitle')}>
    <div className="band-toolbar">
      <button type="button" data-testid="band-toggle" aria-expanded={!!open} onClick={()=>update({open:!open})}>
        <i aria-hidden="true"/>{t('bandTitle')} {open?'▴':'▾'}
      </button>
      {!open&&<span>{custom?t('bandManualOption'):t(extrapolated?'bandAdultStudy':'bandStudy')+' · '+t(endpoint?endpoint:study.label)}</span>}
      {open&&study&&<div role="group" aria-label={t('bandSource')}>
        <button type="button" data-testid="band-study" aria-pressed={!custom} onClick={()=>update({manual:false})}>{t(extrapolated?'bandAdultStudy':'bandStudy')}</button>
        <button type="button" data-testid="band-custom" aria-pressed={!!custom} onClick={()=>update({manual:true})}>{t('bandManualOption')}</button>
      </div>}
    </div>
    {open&&<>
      {!custom&&endpoint&&<div className="band-endpoints" role="group" aria-label={t('bandEndpoint')}>
        {['ventilation','heat'].map(value=><button key={value} type="button" data-testid={'band-'+value}
          aria-pressed={endpoint===value} onClick={()=>update({endpoint:value})}>
          {t(value==='heat'?'bandHeatOption':'bandVentilationOption')}
        </button>)}
      </div>}
      {(!custom||!study)&&<p>{t(note)} {url&&<a target="_blank" rel="noreferrer" href={url}>{citation} ↗</a>}</p>}
      {custom&&<>
        <div className="band-fields">
          {field('lower',lower,'bandLower')}{field('upper',upper,'bandUpper')}
          <button type="button" onClick={()=>update({lower:'',upper:''})}>{t('bandClear')}</button>
        </div>
        {!band&&<p role="status" className={lower&&upper?'graph-axis-note':''}>{t(lower&&upper?'bandInvalid':'bandEnter')}</p>}
      </>}
      {band&&<p className="graph-band-note" data-testid="graph-band-note" aria-live="polite">
        <i aria-hidden="true"/>{t(band.label)} <strong>{band.lower}–{band.upper} {unit}</strong>
      </p>}
      <p className="band-warning">{t('ceBandCaution')}</p>
      {clipped&&<p className="graph-axis-note" role="status">{t('bandClipped')}</p>}
    </>}
  </section>;
}
