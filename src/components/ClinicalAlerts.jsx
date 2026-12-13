export default function ClinicalAlerts({ alerts, t }) {
  return <details className="border rounded-lg p-2 text-xs text-slate-600 dark:text-slate-300">
    <summary className="cursor-pointer">{t('numericChecks')} ({alerts.length})</summary>
    <p className="mt-2">{t('alertsDisclaimer')}</p>
    {!alerts.length && <p>{t('alertsStable')}</p>}
    {alerts.map(a => <div key={a.id} className="mt-2">
      <b>{t(a.titleKey, a.bodyParams)}</b>
      <p>{t(a.bodyKey, a.bodyParams)}</p>
    </div>)}
  </details>;
}
