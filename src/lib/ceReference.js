import {CE_HALF_LIVES} from './drugs.js';

// All numbers below use the plotted unit (ng/mL). They never enter the solver,
// the combined index, case data, or a dose calculation.
const noguchi={citation:'Noguchi 2009',url:'https://pubmed.ncbi.nlm.nih.gov/19860225/'};
const olofsen={citation:'Olofsen 2026 · Table 2',url:'https://pubmed.ncbi.nlm.nih.gov/41656122/'};

// Table 2 reports interquartile ranges of potency estimates. Each endpoint
// requires its own delay. Do not combine bounds across rows or interpolate.
const endpoints={
  Hydromorphone:{heat:[3.4,5.5],ventilation:[2.8,4.0]},
  Morphine:{heat:[35.8,60.7],ventilation:[7.0,10.6]},
};

// Relevant studies with different endpoints, concentration types or model assumptions.
const background={
  Remifentanil:{citation:'Minto 1997',url:'https://pubmed.ncbi.nlm.nih.gov/9009936/'},
  Sufentanil:{citation:'PMID 14633756',url:'https://pubmed.ncbi.nlm.nih.gov/14633756/'},
  Methadone:{citation:'PMID 40859435',url:'https://pubmed.ncbi.nlm.nih.gov/40859435/'},
  Propofol:{citation:'PMID 33317804',url:'https://pubmed.ncbi.nlm.nih.gov/33317804/'},
  Remimazolam:{citation:'PMC11061366',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC11061366/'},
};

// Age changes the source label only. Reference selection must never change
// the case's PK model, ke0 or the simulated Ce curve.
export function ceReference(drug,model,patient,delay,selectedEndpoint) {
  const extrapolated=patient.age<18;
  if(drug==='Fentanyl') {
    return {...noguchi,extrapolated,note:'bandFentanylNote',study:{label:'bandExtubation',lower:1.2,upper:2}};
  }
  if(Object.hasOwn(endpoints,drug)) {
    const matchedEndpoint=CE_HALF_LIVES[model]?.[delay]?delay:null;
    const endpoint=['heat','ventilation'].includes(selectedEndpoint)?selectedEndpoint:(matchedEndpoint??'ventilation');
    const [lower,upper]=endpoints[drug][endpoint];
    return {...olofsen,extrapolated,endpoint,note:endpoint===matchedEndpoint?'bandIqrNote':'bandIndependent',
      study:{lower,upper,label:endpoint==='heat'?'bandHeat':'bandVentilation'}};
  }
  if(Object.hasOwn(background,drug))return {...background[drug],note:'band'+drug};
  return {note:'bandUnavailable'};
}

export function customCeBand({lower='',upper=''}) {
  // Decimal input in the displayed unit. Reject partial parses and exponents.
  const valid=value=>typeof value==='string'&&/^(?:\d{1,8}(?:\.\d{0,6})?|\.\d{1,6})$/.test(value);
  if(!valid(lower)||!valid(upper)||Number(lower)>=Number(upper))return null;
  return {lower:Number(lower),upper:Number(upper),label:'bandManual'};
}
