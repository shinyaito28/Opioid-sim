// Numerical comparisons only. Retain stable record IDs for saved integrations.
import { durationAbove } from './metrics.js';
const MIN_DURATION = 5;
const INDEX_THRESHOLD = 0.7;
const GAP_MIN = 30;

export function computeAlerts({ simByDrug, ranges, events, activeOpioids, simDuration }) {
  const alerts = [];
  if (!activeOpioids || activeOpioids.length === 0) return alerts;

  for (const drug of activeOpioids) {
    const sim = simByDrug.get(drug);
    const range = ranges[drug];
    if (!sim || !sim.length || !range || !sim.some(p => p.ce != null)) continue;
    const { analgesiaMin, analgesiaMax, respiratoryRisk } = range;

    let peakCe = 0;
    let maxConsecAboveResp = durationAbove(sim, respiratoryRisk, 'ce', true) ?? 0;
    let everReachedAnalgesia = false;
    let lastAboveAnalgesiaMin = -1;
    for (const p of sim) {
      const ce = p.ce ?? 0;
      if (ce > peakCe) { peakCe = ce; }
      if (analgesiaMin != null && ce >= analgesiaMin) {
        everReachedAnalgesia = true;
        lastAboveAnalgesiaMin = p.time;
      }
    }

    if (respiratoryRisk != null && maxConsecAboveResp >= MIN_DURATION) {
      alerts.push({
        id: `${drug}-sustainedResp`,
        drug,
        titleKey: 'alertSustainedRespTitle',
        bodyKey: 'alertSustainedRespBody',
        bodyParams: { drug, minutes: Number(maxConsecAboveResp.toFixed(1)), threshold: respiratoryRisk },
      });
    }

    if (analgesiaMin != null && !everReachedAnalgesia) {
      alerts.push({
        id: `${drug}-undertreatment`,
        drug,
        titleKey: 'alertUndertreatmentTitle',
        bodyKey: 'alertUndertreatmentBody',
        bodyParams: { drug, peak: peakCe.toFixed(2), threshold: analgesiaMin },
      });
    }

    if (
      analgesiaMin != null &&
      respiratoryRisk != null &&
      analgesiaMin > respiratoryRisk
    ) {
      alerts.push({
        id: `${drug}-invertedWindow`,
        drug,
        titleKey: 'alertInvertedWindowTitle',
        bodyKey: 'alertInvertedWindowBody',
        bodyParams: { drug, analgesia: analgesiaMin, resp: respiratoryRisk },
      });
    }

    if (
      analgesiaMin != null &&
      everReachedAnalgesia &&
      lastAboveAnalgesiaMin >= 0 &&
      simDuration - lastAboveAnalgesiaMin >= GAP_MIN &&
      (sim[sim.length - 1]?.ce ?? 0) < analgesiaMin
    ) {
      alerts.push({
        id: `${drug}-waning`,
        drug,
        titleKey: 'alertWaningTitle',
        bodyKey: 'alertWaningBody',
        bodyParams: { drug, sinceMin: simDuration - lastAboveAnalgesiaMin },
      });
    }
  }

  let maxDepression = 0;
  let maxDepressionAt = 0;
  const sampleTimes = (simByDrug.get(activeOpioids[0]) || []).map(p => p.time);
  const len = sampleTimes.length;
  for (let t = 0; t < len; t++) {
    let R = 0;
    for (const drug of activeOpioids) {
      const sim = simByDrug.get(drug);
      const point = sim?.[t];
      if (!point) continue;
      const respRisk = ranges[drug]?.respiratoryRisk;
      if (!respRisk) continue;
      R += (point.ce || 0) / respRisk;
    }
    const dep = R / (1 + R);
    if (dep > maxDepression) { maxDepression = dep; maxDepressionAt = sampleTimes[t]; }
  }
  if (maxDepression >= INDEX_THRESHOLD) {
    alerts.push({
      id: 'combined-severeDepression',
      titleKey: 'alertSevereDepressionTitle',
      bodyKey: 'alertSevereDepressionBody',
      bodyParams: { fraction: maxDepression.toFixed(3), at: maxDepressionAt },
    });
  }

  return alerts;
}
