import { ginsbergVolumes } from './drugs.js';

// These are selection rules, not validated age cutoffs.
export const getBestModel = (drug, age) => {
  const isPeds = age < 12;
  if (drug === 'Fentanyl') return isPeds ? 'Ginsberg (Pediatric)' : 'Bae (2020) Adult';
  if (drug === 'Remifentanil') return isPeds ? 'Rigby-Jones (Pediatric)' : 'Minto (Adult)';
  if (drug === 'Morphine') {
    if (age < 1) return 'Anand (2008) Neonate'; // Under 1 year used as proxy for neonate/infant focus
    if (isPeds) return 'Bouwmeester (2004) Pediatric';
    return 'Mazoit (2007) Adult';
  }
  if (drug === 'Hydromorphone') return isPeds ? 'Balyan (2020) Pediatric' : 'Jeleazcov (2014) Adult';
  if (drug === 'Methadone') return 'Standard (Adult)';
  if (drug === 'Sufentanil') return isPeds ? 'Bartkowska-Sniatkowska (2016) PICU' : 'Gepts (1995) Adult';
  if (drug === 'Propofol') return 'Eleveld (2018) General-purpose'; // Eleveld covers all ages
  if (drug === 'Remimazolam') return 'Eleveld (2025) Adult';
  if (drug === 'Ketamine') return 'Noppers (2011) S-ketamine';
  if (drug === 'Dexmedetomidine') return 'Hannivoort (2015) Adult';
  return 'Bae (2020) Adult';
};

// Numeric bounds are reported study ranges where known. Adult/pediatric
// labels use an additional conservative population flag, never a calculation gate.
const evidence = {
  Bae: [32861508, '成人の腹部手術。Ceの速度定数は別研究の値です。', 'Adult abdominal surgery. The Ce rate constant comes from another study.'],
  Shafer: [2248388, '体格によらず固定値です。原著の全係数は未照合です。', 'Fixed parameters. Full coefficients have not been verified.'],
  Ginsberg: [8968173, '2〜11歳、投与は最長4時間。表2の2区画モデルを使い、Ceは仮定値で計算します。', 'Ages 2–11, infusion up to 4 h. Table 2, two compartments. Ce uses an assumed rate.', [2,11]],
  Scott: [3919613, '脳波を評価した研究です。小児への適用と体重補正は未検証です。', 'EEG endpoint. Pediatric use and weight scaling are unverified.'],
  Minto: [9009935, '20〜85歳の健常者。Ceは脳波の評価用です。', 'Healthy volunteers aged 20–85. Ce reflects EEG equilibration.', [20,85]],
  'Rigby-Jones': [17578905, '生後1か月〜9歳3か月、心臓手術後の人工呼吸中。10.5 kgを基準に体重補正し、Ceには仮定値を使います。', 'Ventilated children after cardiac surgery, 1 month to 9.25 years. Scaled from 10.5 kg, with an assumed Ce rate.', [1/12,9.25]],
  Anand: ['PMC2733178', '出生時を在胎40週と仮定します。早産の補正と代謝物の計算は含みません。', 'Assumes birth at 40 weeks. Prematurity and metabolites are omitted.'],
  Bouwmeester: [14722170, '術後の0〜3歳。親薬物の成熟を近似し、ビリルビンの影響と代謝物の濃度は計算しません。', 'Postoperative patients aged 0–3. Approximate parent maturation only. Bilirubin and metabolite concentrations are omitted.', [0,3]],
  Mazoit: [17578959, '成人の親薬物のみの近似です。原著のM3G、M6Gと腎機能の影響は含みません。', 'Adult parent-drug approximation. M3G, M6G and renal effects are omitted.'],
  Jeleazcov: [23958818, '心臓手術を受けた40〜81歳。補足表S1のPK式を使い、Ceは仮定値で計算します。', 'Cardiac surgery, ages 40–81. PK from Table S1, assumed Ce rate.', [40,81]],
  Balyan: [32702184, '4〜18歳、23〜89.6 kg。Ceの速度定数は仮定値です。', 'Ages 4–18, 23–89.6 kg. Assumed Ce rate.', [4,18],[23,89.6]],
  Standard: [null, '簡略式です。係数の出典は確認できていません。', 'Simplified equations. Parameter source unverified.'],
  Pediatric: [null, '成人の簡略式を体重で補正しています。小児での検証はありません。', 'Scaled adult approximation. Unverified in children.'],
  Ward: [24666686, '月経後33週〜15歳のデータに基づく体重補正式です。Ceと合算指標の分母は仮定値です。', 'Scaled from 33 weeks PMA to 15 years. Ce rate and index denominator are assumed.', [0,15]],
  Gepts: [8533912, '成人の対数平均値を使用。Ceの速度定数は仮定値です。', 'Adult log means. Assumed Ce rate.'],
  'Bartkowska-Sniatkowska': ['https://doi.org/10.1002/jcph.577', '小児集中治療。消失クリアランスは出版社の45.3 L/h（70 kg換算）を暫定採用。PubMedの5.3 L/hと異なり、原著表は未確認です。', 'Pediatric ICU. Provisional clearance of 45.3 L/h per 70 kg from the publisher. PubMed reports 5.3. Original table unconfirmed.'],
  Propofol: [29661412, '研究対象は月経後27週〜88歳、0.68〜160 kg。動脈血、出生時は在胎40週と仮定します。BISは計算しません。', 'Study range 27 weeks PMA to 88 years, 0.68–160 kg. Arterial sampling, birth at 40 weeks assumed. BIS is not calculated.', [0,88],[0.68,160]],
  Remimazolam: ['PMC12597572', '6〜93歳、21〜171 kg。肝機能正常を仮定し、MOAA/S用の速度定数でCeを計算します。BISや鎮静スコアは算出しません。', 'Ages 6–93, 21–171 kg. Normal hepatic function assumed. MOAA/S equilibration only, no BIS or sedation score.', [6,93],[21,171]],
  Noppers: ['PMC3560924', 'S-ケタミンのCpのみ。ラセミ体や代謝物は扱いません。', 'S-ketamine Cp only. Racemate and metabolites are excluded.'],
  Hannivoort: [26068206, '20〜70歳、51〜110 kgの健常者。Cpのみで、鎮静深度は算出しません。', 'Healthy volunteers, ages 20–70, 51–110 kg. Cp only. No sedation depth prediction.', [20,70],[51,110]],
};

export const hasCoadmin = drug => drug === 'Propofol' || drug === 'Remimazolam';

export function describeModel(drug, model, patient, ja = false, prolongedFentanyl = false) {
  const key = drug === 'Methadone' ? 'Ward' : hasCoadmin(drug) ? drug : model.split(' ')[0];
  const [source, japanese, english, ages, weights] = evidence[key];
  const outside = (x, range) => range && (x < range[0] || x > range[1]);
  const { age, weight } = patient;
  const ageFlag = ages ? outside(age, ages)
    : key === 'Anand' ? age >= 1
    : model.includes('Pediatric') || model.includes('PICU') ? age >= 18
    : (model.includes('Adult') || key === 'Noppers') && age < 18;
  const weightFlag = !!outside(weight, weights);
  const fallback = key === 'Ginsberg' && ginsbergVolumes(patient).weightOnly;
  const name = key === 'Ward' ? 'Ward (2014)' : key === 'Remimazolam' ? 'Eleveld (2025)' : key === 'Scott' ? 'Scott (1985)' : model;
  const url = !source ? null : typeof source === 'number' ? 'https://pubmed.ncbi.nlm.nih.gov/' + source + '/'
    : source.startsWith('PMC') ? 'https://pmc.ncbi.nlm.nih.gov/articles/' + source + '/' : source;
  const durationFlag = key === 'Ginsberg' && prolongedFentanyl;
  const flag = fallback ? 'weightFallback' : ageFlag || weightFlag || durationFlag ? 'outsideStudy'
    : !source || ['Shafer','Scott','Mazoit','Bouwmeester','Anand','Rigby-Jones','Bartkowska-Sniatkowska','Noppers'].includes(key)
      ? 'approximateModel' : null;
  return { name, url, flag, ageFlag, weightFlag, durationFlag, fallback, note: ja ? japanese : english };
}
