export const getModelRequirements = (drug, model) => {
  if (drug === 'Remifentanil' && model.includes('Minto')) return ['age', 'weight', 'height', 'gender'];
  if (drug === 'Hydromorphone' && model.includes('Jeleazcov')) return ['age', 'weight'];
  if (drug === 'Fentanyl' && model.includes('Shafer')) return [];
  if (drug === 'Methadone') return ['weight'];
  if (model.startsWith('Gepts')) return [];
  if (/^(Ginsberg|Anand|Bouwmeester)/.test(model)) return ['weight','age'];
  if (drug === 'Propofol') return ['age', 'weight', 'height', 'gender']; // Eleveld uses all four covariates
  if (drug === 'Remimazolam') return ['weight','age','gender'];
  if (drug === 'Ketamine') return ['weight']; // Noppers 2011 allometric W/70
  if (drug === 'Dexmedetomidine') return ['weight']; // Hannivoort 2015 — weight is the only covariate
  return ['weight'];
};

import {getBestModel} from './therapeuticReferences.js';
export {getBestModel};

export const resolveModel = (drug,age,modelByDrug={}) => modelByDrug[drug]||getBestModel(drug,age);
export function chooseModel(modelByDrug,drug,choice) {
  const next={...modelByDrug};
  if(choice==='auto')delete next[drug];
  else next[drug]=choice;
  return next;
}
