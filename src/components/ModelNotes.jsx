import { useTranslation } from 'react-i18next';
import { CE_HALF_LIVES } from '../lib/drugs';
import { getBestModel, describeModel, hasCoadmin } from '../lib/therapeuticReferences';

export default function ModelNotes({patient,drug,prolongedFentanyl,activeDrugs,modelByDrug,modelChanges,setModelChanges,
  legacyNotice,setLegacyNotice,pkOptions,setPkOptions}) {
  const { t, i18n } = useTranslation();
  const shown = [...new Set([drug,...activeDrugs])];
  const changes = modelChanges.filter(c => shown.includes(c.drug));
  const selected = d => modelByDrug[d] || getBestModel(d,patient.age);
  const notice = 'text-xs text-amber-800 dark:text-amber-200';
  return <>
    {legacyNotice && <p role="status" data-testid="legacy-notice" className={notice}>
      {t('modelMigration')} <button className="underline" onClick={()=>setLegacyNotice(false)}>{t('acknowledge')}</button>
    </p>}
    {!!changes.length && <div role="status" data-testid="model-change" className={notice}>
      {t('modelSwitched')} {changes.map(c =>
        <span key={c.drug} className="mr-2">{c.drug} · {c.from} → {c.to}</span>)}
      <button className="underline" onClick={()=>setModelChanges([])}>{t('acknowledge')}</button>
    </div>}
    <div className="flex flex-wrap items-start gap-2 text-xs">
      {shown.map(d => {
        const m = selected(d);
        const info = describeModel(d,m,patient,i18n.language.startsWith('ja'),prolongedFentanyl);
        return <details key={d} className="max-w-full open:w-full" data-testid={'model-' + d}>
          <summary className="cursor-pointer text-slate-700 dark:text-slate-200">
            <b>{t('entryDrug'+d,{defaultValue:d})}</b> · {t(modelByDrug[d] ? 'modelFixed' : 'modelAuto')} · {info.name}
            {info.flag && <span className="ml-1 text-amber-700 dark:text-amber-300">△ {t(info.flag)}</span>}
            {CE_HALF_LIVES[m] && <span> · {t(pkOptions.delay)}</span>}
          </summary>
          <div className="pl-4 py-2 space-y-1">
            {info.fallback && <p>{t('weightFallbackReason')}</p>}
            {info.ageFlag && <p>{t('outsideAge')}</p>}
            {info.durationFlag && <p>{t('outsideDuration')}</p>}
            {info.weightFlag && <p>{t('outsideWeight')}</p>}
            <p>{info.note} {info.url && <a href={info.url} className="underline" target="_blank" rel="noreferrer">{t('viewLiteratureLabel')}</a>}</p>
          </div>
        </details>;
      })}
    </div>
    {shown.some(hasCoadmin) && <label className="block text-xs">
      <input type="checkbox" data-testid="coadmin" checked={pkOptions.opioidCoadmin}
        onChange={e => setPkOptions({...pkOptions,opioidCoadmin:e.target.checked})}/> {t('coadminSetting')} · <b>{t(pkOptions.opioidCoadmin ? 'withOpioid' : 'withoutOpioid')}</b>
      <span className="block">{t('coadminHint')}</span>
    </label>}
    {shown.some(d => CE_HALF_LIVES[selected(d)]) && <label className="block text-xs">
      {t('delaySetting')} <select data-testid="ce-delay" className="border rounded p-1 bg-white dark:bg-slate-900" value={pkOptions.delay} onChange={e=>setPkOptions({...pkOptions,delay:e.target.value})}>
        {['legacy','heat','ventilation'].map(k=><option key={k} value={k}>{t(k)}</option>)}
      </select> {t('delayHint')}
    </label>}
    <p className="text-xs text-slate-500 dark:text-slate-400">{t('modelLimitNote')}</p>
  </>;
}
