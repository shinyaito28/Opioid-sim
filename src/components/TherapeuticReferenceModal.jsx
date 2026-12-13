import ViewportDialog from './ViewportDialog';
import { useTranslation } from 'react-i18next';
import { describeModel } from '../lib/therapeuticReferences';
import { AVAILABLE_MODELS } from '../lib/drugs';

export default function TherapeuticReferenceModal({ drug, patient, model, open, onClose }) {
  const { t, i18n } = useTranslation();
  if(!open) return null;
  return <ViewportDialog open={open} onClose={onClose} t={t} width={600} testId="reference-dialog"
    title={t('entryDrug'+drug,{defaultValue:drug})+' · '+t('therapeuticReferenceTitle')}>
        <div className="text-sm text-slate-800 dark:text-slate-100 space-y-3">
          <p>{t('bandHint')} {t('modelLimitNote')}</p>
          {AVAILABLE_MODELS[drug].map(m => {
            const info = describeModel(drug,m,patient,i18n.language.startsWith('ja'));
            return <section key={m} className="border-t pt-2">
              <b>{m === model && '● '}{info.name}</b>
              {info.flag && <span className="ml-1 text-amber-700 dark:text-amber-300">△ {t(info.flag)}</span>}
              <p>{info.note}</p>
              {info.fallback && <p>{t('weightFallbackReason')}</p>}
              {info.url && <a href={info.url} target="_blank" rel="noreferrer" className="underline">{t('viewLiteratureLabel')}</a>}
            </section>;
          })}
          {['Morphine','Hydromorphone'].includes(drug) && <p>{t('delayHint')} <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/41656122/" target="_blank" rel="noreferrer">Olofsen 2026</a></p>}
          {drug === 'Hydromorphone' && <a className="underline" href="https://cdn-links.lww.com/permalink/aln/b/aln_2015_10_07_jeleazcov_201409064_sdc1.pdf#page=7" target="_blank" rel="noreferrer">Jeleazcov · Table S1</a>}
          {drug === 'Propofol' && <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/30032904/" target="_blank" rel="noreferrer">Eleveld · Corrigendum</a>}
        </div>
  </ViewportDialog>;
}
