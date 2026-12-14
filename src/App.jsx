import {useEffect,useMemo,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import TopBar from './components/TopBar';
import SimpleDosePanel from './components/SimpleDosePanel';
import SimpleHistory from './components/SimpleHistory';
import SimpleGraph from './components/SimpleGraph';
import TherapeuticReferenceModal from './components/TherapeuticReferenceModal';
import {getPKParameters,convertToStandardUnit} from './lib/drugs.js';
import {resolveModel,chooseModel,getModelRequirements} from './lib/modelSelection.js';
import {processEvents,simulateConcentration} from './lib/simulation.js';
import {validatePatient,validateDuration,newEventId,isValidPatient} from './lib/validation.js';
import ModelNotes from './components/ModelNotes';
import ComparisonDetails from './components/ComparisonDetails';
import {describeModel,hasCoadmin} from './lib/therapeuticReferences.js';
import {CE_HALF_LIVES,AVAILABLE_MODELS} from './lib/drugs.js';
import {CALCULATION_VERSION,DEFAULT_PK_OPTIONS} from './lib/state.js';
import {elapsedMinutes,localDate} from './lib/clock.js';
import {upsertCondition,deleteCondition,createInfusion,editCondition,validEntryMinute,legacyStreams} from './lib/simpleInput.js';
import {BACKUP_KEY,LEGACY_KEY,readSimpleStorage,writeSimpleStorage,validateSimpleSnapshot,caseFingerprint} from './lib/simpleStorage.js';
import {createUndoHistory} from './lib/undo.js';
import {useDarkMode} from './hooks/useDarkMode';
import {estimateGrowth} from './lib/growth.js';
import {graphSampleStart} from './lib/graphContext.js';
import {scrollApplicationBy} from './lib/appViewport.js';
import {newCaseWithArchive} from './lib/caseDraft.js';
import {fitGraphRange,rangeForEvent} from './lib/graphFit.js';

function freshCase() {
  const now=new Date(),start=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
  return {schemaVersion:5,calculationVersion:CALCULATION_VERSION,pkOptions:DEFAULT_PK_OPTIONS,legacyNotice:false,patient:{age:10,weight:30,height:138,gender:'male'},
    drug:'Fentanyl',modelByDrug:{},events:[],simDuration:120,plotStart:0,manualRange:false,autoFillStats:false,
    therapeuticOverrides:{},savedTraces:[],savedScenarios:[],lastDoseByDrug:{},isClockMode:true,
    simSettings:{startTime:start,clockStartDate:localDate(now)},entryMinute:0,includePlanned:true};
}
function hydrate(data) {
  const defaults=freshCase(),d=validateSimpleSnapshot(data);
  return {...defaults,...d,calculationVersion:CALCULATION_VERSION,pkOptions:d.pkOptions??DEFAULT_PK_OPTIONS,
    legacyNotice:d.calculationVersion!==CALCULATION_VERSION||!!d.legacyNotice,isClockMode:true,simSettings:{startTime:d.simSettings?.startTime??d.startTime??defaults.simSettings.startTime,
    clockStartDate:d.simSettings?.clockStartDate??d.clockStartDate??defaults.simSettings.clockStartDate},
    entryMinute:validEntryMinute(d.entryMinute)?d.entryMinute:d.events.at(-1)?.time??0};
}
function calculate(s) {
  validatePatient(s.patient);validateDuration(s.simDuration);
  const data=new Map(),params=new Map(),first=graphSampleStart({start:s.plotStart,end:s.simDuration},s.events);
  for(const drug of new Set([s.drug,...s.events.map(e=>e.drug)])) {
    const p=getPKParameters(drug,resolveModel(drug,s.patient.age,s.modelByDrug),s.patient,s.pkOptions);
    params.set(drug,p);data.set(drug,simulateConcentration(processEvents(s.events.filter(e=>e.drug===drug),s.simDuration),p,s.simDuration,drug,first,true));
  }
  return {data,params};
}
export default function App() {
  const {t,i18n}=useTranslation();
  const [state,setState]=useState(freshCase),[patientDraft,setPatientDraft]=useState(state.patient);
  const [storageReady,setStorageReady]=useState(false),[storageError,setStorageError]=useState(''),[inputError,setInputError]=useState('');
  const [now,setNow]=useState(()=>new Date()),[minute,setMinute]=useState(0),[editing,setEditing]=useState(null),[editSession,setEditSession]=useState(0);
  const [bandSettings,setBandSettings]=useState({});
  const [referenceOpen,setReferenceOpen]=useState(false),[showTraces,setShowTraces]=useState(false);
  const [currentScenarioId,setCurrentScenarioId]=useState(null),[lastSavedAt,setLastSavedAt]=useState(null),[caseNotice,setCaseNotice]=useState(false);
  const [modelChanges,setModelChanges]=useState([]);
  const [isDark,setIsDark]=useDarkMode();
  const history=useRef(createUndoHistory(state)),latest=useRef(state),nextSession=useRef(0),panelRef=useRef(null);
  const scenarioBaseline=useRef(null);
  latest.current=state;
  useEffect(()=>{
    try {const restored=readSimpleStorage(localStorage);
      if(restored.data){const loaded=hydrate(restored.data);calculate(loaded);history.current.reset(loaded);
        latest.current=loaded;setState(loaded);setPatientDraft(loaded.patient);setMinute(loaded.entryMinute);}
      setStorageReady(true);
    }catch{setStorageError('savedStateInvalid');}
  },[]);
  // Keep the displayed minute current after a suspended tab or installed PWA resumes.
  useEffect(()=>{
    let timer;
    const refresh=()=>{
      clearTimeout(timer);
      const date=new Date();
      setNow(date);
      timer=setTimeout(refresh,60000-date.getTime()%60000);
    };
    refresh();
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pageshow',refresh);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('pageshow',refresh);
    };
  },[]);
  useEffect(()=>{
    if(!storageReady)return;
    try{writeSimpleStorage(localStorage,state);setLastSavedAt(Date.now());setStorageError('');}catch{setStorageError('saveFailed');}
  },[state,storageReady]);
  useEffect(()=>{
    const reveal=e=>{if(!panelRef.current?.contains(e.target)||!e.target.matches('input'))return;
      setTimeout(()=>{if(document.activeElement!==e.target)return;
        const v=window.visualViewport,bottom=(v?.height??window.innerHeight)+(v?.offsetTop??0),rect=e.target.getBoundingClientRect();
        if(rect.bottom>bottom-20)scrollApplicationBy(window,document,{top:rect.bottom-bottom+32,behavior:'smooth'});},180);};
    document.addEventListener('focusin',reveal);return()=>document.removeEventListener('focusin',reveal);
  },[]);
  const computed=useMemo(()=>calculate(state),[state]);
  const accept=(patch,group=null)=>{
    try{const next=validateSimpleSnapshot({...latest.current,...patch});calculate(next);
      const prev=latest.current;
      if (patch.patient && prev.patient.age!==next.patient.age) {
        const changes=[...new Set([next.drug,...next.events.map(e=>e.drug)])].filter(d=>!next.modelByDrug[d])
          .map(drug=>({drug,from:resolveModel(drug,prev.patient.age),to:resolveModel(drug,next.patient.age)}))
          .filter(c=>c.from!==c.to);
        if(changes.length)setModelChanges(changes);
      }
      if(patch.modelByDrug)setModelChanges([]);
      if(patch.simSettings||JSON.stringify(prev.patient)!==JSON.stringify(next.patient))setBandSettings({});
      history.current.update(next,group);latest.current=next;setState(next);setInputError('');return true;
    }catch(error){setInputError(({RATE_COLLISION:'simpleRateCollision',LEGACY_STREAMS:'simpleLegacyStreams'})[error.code]||'invalidInput');return false;}
  };
  const start=state.simSettings.startTime,model=resolveModel(state.drug,state.patient.age,state.modelByDrug);
  const currentMinute=elapsedMinutes(now,state.simSettings.clockStartDate,start),data=computed.data.get(state.drug)||[],params=computed.params.get(state.drug);
  // Keep comparison settings local to this case and the selected model/endpoint.
  const bandKey=[state.drug,model,CE_HALF_LIVES[model]?state.pkOptions.delay:'',
    hasCoadmin(state.drug)?state.pkOptions.opioidCoadmin:''].join('|');
  const canCompare=!!params?.ke0&&isValidPatient(patientDraft)&&JSON.stringify(patientDraft)===JSON.stringify(state.patient);
  const bandConfig=canCompare?(bandSettings[bandKey]||{}):{};
  const updateBand=patch=>setBandSettings(prev=>({...prev,[bandKey]:{...prev[bandKey],...patch}}));
  const editingEvent=editing==null?null:state.events.find(e=>e.id===editing);
  const done=()=>{setEditing(null);history.current.endGroup();};
  const entryNow=()=>{const s=latest.current,value=elapsedMinutes(new Date(),s.simSettings.clockStartDate,s.simSettings.startTime);
    if(validEntryMinute(value)){setMinute(value);setInputError('');return value;}setInputError('simpleClockWindow');return null;};
  const completePatient=()=>{
    if(!isValidPatient(patientDraft)){setInputError('patientInvalid');return;}
    if(!latest.current.events.length){const fresh=freshCase();if(accept({patient:patientDraft,simSettings:fresh.simSettings,entryMinute:0}))setMinute(0);}
    else entryNow();
  };
  const updatePatient=patient=>{
    const previous=latest.current.patient;
    if(latest.current.autoFillStats&&Number.isFinite(patient.age)&&(patient.age!==previous.age||patient.gender!==previous.gender))
      patient={...patient,...estimateGrowth(patient.age,patient.gender)};
    setPatientDraft(patient);if(isValidPatient(patient))accept({patient},'patient-edit');else setInputError('patientInvalid');
  };
  const condition=(d,id,old={})=>d.type==='bolus'?{...old,id,drug:d.drug,type:'bolus',time:d.time,amount:d.value}:
    {...old,...createInfusion(d.drug,d.time,d.value,d.unit,latest.current.patient.weight,convertToStandardUnit,id)};
  const report=error=>setInputError(({RATE_COLLISION:'simpleRateCollision',LEGACY_STREAMS:'simpleLegacyStreams'})[error.code]||'invalidInput');
  const add=d=>{
    try{const patch={events:upsertCondition(latest.current.events,condition(d,newEventId())),entryMinute:minute};
      const range=rangeForEvent({start:latest.current.plotStart,end:latest.current.simDuration},d.time,latest.current.manualRange);
      patch.plotStart=range.start;patch.simDuration=range.end;
      return accept(patch);
    }catch(error){report(error);return false;}
  };
  const edit=(id,d,session)=>{
    const old=latest.current.events.find(e=>e.id===id);
    if(!old||old.drug!==d.drug||old.type!==d.type)return false;
    try{const patch={events:upsertCondition(latest.current.events,editCondition(old,d,latest.current.patient.weight,convertToStandardUnit)),entryMinute:minute};
      if(old.time!==d.time){
        const range=rangeForEvent({start:latest.current.plotStart,end:latest.current.simDuration},d.time,latest.current.manualRange);
        patch.plotStart=range.start;patch.simDuration=range.end;
      }
      return accept(patch,'edit-'+session);}
    catch(error){report(error);return false;}
  };
  const openEdit=e=>{if(e.type==='infusion'&&legacyStreams(latest.current.events,e.drug)){setInputError('simpleLegacyStreams');return;}
    history.current.endGroup();setEditing(e.id);setEditSession(++nextSession.current);};
  const remove=id=>{try{if(accept({events:deleteCondition(latest.current.events,id)}))done();}catch(error){report(error);}};
  const undo=direction=>{setModelChanges([]);done();setCaseNotice(false);setEditSession(++nextSession.current);
    const s=direction==='undo'?history.current.undo():history.current.redo();
    if(JSON.stringify(s.patient)!==JSON.stringify(state.patient)||JSON.stringify(s.simSettings)!==JSON.stringify(state.simSettings))
      setBandSettings({});
    latest.current=s;setState(s);setPatientDraft(s.patient);setMinute(s.entryMinute??minute);setInputError('');setCurrentScenarioId(null);};
  const saveScenario=(id=null,name=null)=>{
    const data=validateSimpleSnapshot(latest.current);delete data.savedScenarios;delete data.savedTraces;
    const entry={id:id??newEventId(),name:name||t('entryDrug'+state.drug,{defaultValue:state.drug})+' '+start,timestamp:Date.now(),data};
    if(accept({savedScenarios:id?state.savedScenarios.map(s=>s.id===id?{...entry,name:s.name}:s):[entry,...state.savedScenarios]})){
      scenarioBaseline.current=caseFingerprint(latest.current);setCurrentScenarioId(entry.id);
    }
  };
  const restore=(d,preserveLibrary=true)=>{const loaded=hydrate(d);setCaseNotice(false);
    if(accept({...loaded,savedScenarios:preserveLibrary?state.savedScenarios:loaded.savedScenarios,savedTraces:preserveLibrary?state.savedTraces:loaded.savedTraces})){done();setEditSession(++nextSession.current);setMinute(loaded.entryMinute);setPatientDraft(loaded.patient);setCurrentScenarioId(null);return true;}return false;};
  const loadScenario=s=>{try{if(restore(s.data)){scenarioBaseline.current=caseFingerprint(latest.current);setCurrentScenarioId(s.id);}}catch{setInputError('savedStateInvalid');}};
  const newCase=()=>{
    if(!storageReady||storageError)return;
    try{const fresh=freshCase(),next=newCaseWithArchive(latest.current,fresh,{id:newEventId(),
      name:t('caseBeforeNew',{time:new Date().toLocaleString(i18n.language)}),timestamp:Date.now()});
      calculate(next);writeSimpleStorage(localStorage,next);
      if(accept(next)){done();setEditSession(++nextSession.current);setMinute(next.entryMinute);setPatientDraft(next.patient);
        setCurrentScenarioId(null);scenarioBaseline.current=null;setCaseNotice(true);}
    }catch{setInputError('saveFailed');}
  };
  const exportData=()=>{
    const payload={current:latest.current,original:localStorage.getItem(BACKUP_KEY)??localStorage.getItem(LEGACY_KEY)};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='opioid-sim-backup.json';link.click();URL.revokeObjectURL(url);
  };
  const restoreOriginal=()=>{try{const raw=localStorage.getItem(BACKUP_KEY)??localStorage.getItem(LEGACY_KEY);if(!raw)throw new Error();restore(JSON.parse(raw),false);}catch{setInputError('savedStateInvalid');}};
  const importBackup=async event=>{
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    try{if(file.size>10*1024*1024)throw new Error();const payload=JSON.parse(await file.text());restore(payload.current??payload,false);}
    catch{setInputError('savedStateInvalid');}
  };
  const matchingTraces=state.savedTraces.filter(tr=>tr.drug===state.drug&&tr.calculationVersion===CALCULATION_VERSION);
  const visibleTraces=showTraces?matchingTraces:[];
  const prolongedFentanyl=state.events.some(e=>e.drug==='Fentanyl'&&e.type==='infusion'&&e.rate>0&&
    Math.min(e.isInfinite?Infinity:e.duration,state.simDuration-e.time)>240);
  const saveCurves=models=>{
    try{
      const {drug,patient,events,simDuration,plotStart,pkOptions}=state;
      const proc=processEvents(events.filter(e=>e.drug===drug),simDuration);
      const first=graphSampleStart({start:plotStart,end:simDuration},events);
      const traces=models.map((m,index)=>{
        const info=describeModel(drug,m,patient,false,prolongedFentanyl);
        const condition=hasCoadmin(drug)?t(pkOptions.opioidCoadmin?'withOpioid':'withoutOpioid'):CE_HALF_LIVES[m]?t(pkOptions.delay):'';
        const points=m===model?data:simulateConcentration(proc,getPKParameters(drug,m,patient,pkOptions),simDuration,drug,first,true);
        const name=[t('entryDrug'+drug),info.name,info.flag&&'△ '+t(info.flag),patient.age+'y',patient.weight+'kg',condition].filter(Boolean).join(' · ');
        return {id:newEventId(),name,drug,calculationVersion:CALCULATION_VERSION,data:structuredClone(points),
          color:['#7c3aed','#0d9488','#ca8a04','#db2777'][(index+matchingTraces.length)%4]};
      });
      if(accept({savedTraces:[...state.savedTraces,...traces]}))setShowTraces(true);
    }catch{setInputError('invalidInput');}
  };
  return <div className="app-shell">
    <TopBar t={t} i18n={i18n} canCompare={canCompare} showRanges={!!bandConfig.open} setShowRanges={open=>updateBand({open})} patient={patientDraft} setPatient={updatePatient}
      onPatientComplete={completePatient} autoFillStats={state.autoFillStats} setAutoFillStats={value=>{
        const patient=value?{...state.patient,...estimateGrowth(state.patient.age,state.patient.gender)}:state.patient;
        if(accept({autoFillStats:value,patient}))setPatientDraft(patient);
      }}
      activeParams={getModelRequirements(state.drug,model)} savedScenarios={state.savedScenarios} saveScenario={saveScenario}
      loadScenario={loadScenario} deleteScenario={id=>{if(accept({savedScenarios:state.savedScenarios.filter(s=>s.id!==id)})&&id===currentScenarioId)setCurrentScenarioId(null);}}
      currentScenarioId={currentScenarioId} isModified={currentScenarioId!=null&&caseFingerprint(state)!==scenarioBaseline.current}
      lastSavedAt={lastSavedAt} isDark={isDark} setIsDark={setIsDark}/>
    <div className="simple-app"><main className="simple-main">
      {(inputError||storageError)&&<div role="alert" className="error-banner">{[inputError,storageError].filter(Boolean).map(key=><p key={key}>{t(key)}</p>)}</div>}
      <div ref={panelRef} className="input-anchor">
        <div className="case-workflow"><button type="button" className="quiet-button new-case-button" data-testid="new-case" disabled={!storageReady||!!storageError} onClick={newCase}>{t('simpleNewCase')}</button>
          <span className="muted">{caseNotice?t('caseStartedSafely'):t('newCaseHint')}</span>
          <div className="undo-strip"><button type="button" className="quiet-button" disabled={!history.current.canUndo} onClick={()=>undo('undo')}>{t('simpleUndo')}</button>
            <button type="button" className="quiet-button" disabled={!history.current.canRedo} onClick={()=>undo('redo')}>{t('simpleRedo')}</button></div></div>
        <SimpleDosePanel drug={state.drug} onDrug={drug=>{done();accept({drug});}}
        patient={state.patient} patientValid={isValidPatient(patientDraft)&&JSON.stringify(patientDraft)===JSON.stringify(state.patient)}
        events={state.events} minute={minute} onMinute={setMinute} startTime={start} onNow={entryNow}
        editingEvent={null} editSession={editSession} onAdd={add} onEdit={edit} onDone={done} t={t}/></div>
      <div className="space-y-1 px-1">
        <ModelNotes patient={state.patient} drug={state.drug} activeDrugs={state.events.map(e=>e.drug)}
          modelByDrug={state.modelByDrug} prolongedFentanyl={prolongedFentanyl} modelChanges={modelChanges}
          setModelChanges={setModelChanges} pkOptions={state.pkOptions} setPkOptions={pkOptions=>accept({pkOptions})}
          legacyNotice={state.legacyNotice} setLegacyNotice={legacyNotice=>accept({legacyNotice})}/>
        <span className="muted" data-testid="calculation-version">{CALCULATION_VERSION}</span>
      </div>
      <SimpleGraph key={state.drug} delay={state.pkOptions.delay} data={data} drug={state.drug} startTime={start} currentMinute={currentMinute} range={{start:state.plotStart,end:state.simDuration}}
        events={state.events} model={model} modelChoice={state.modelByDrug[state.drug]||'auto'}
        onModelChoice={choice=>accept({modelByDrug:chooseModel(state.modelByDrug,state.drug,choice)})}
        onRange={range=>accept({plotStart:range.start,simDuration:range.end,manualRange:true},'range')}
        onFit={()=>{history.current.endGroup();const range=fitGraphRange(latest.current.events,latest.current.drug);
          accept({plotStart:range.start,simDuration:range.end,manualRange:true});history.current.endGroup();}}
        canCompare={canCompare} bandConfig={bandConfig} updateBand={updateBand} savedTraces={visibleTraces}
        patient={state.patient} onSelectEvent={openEdit} t={t}>
        <SimpleHistory events={state.events} drug={state.drug} patient={state.patient} startTime={start} onEdit={openEdit} onDelete={remove}
          editingId={editing} editingEvent={editingEvent} editSession={editSession} onApply={edit} onDone={done} t={t}/>
      </SimpleGraph>
      {state.events.some(e=>e.drug===state.drug&&(e.time<state.plotStart||e.time>state.simDuration))&&<p className="muted">{t('simpleOutsideRange')}</p>}
      {state.events.length>0&&<ComparisonDetails state={state} data={computed.data} t={t}/>}
      <details className="advanced-panel"><summary>{t('simpleDetails')}</summary><div className="advanced-content">
        <button className="quiet-button" onClick={()=>setReferenceOpen(true)}>{t('viewLiteratureLabel')}</button>
        {params&&<dl className="parameter-list">{['V1','V2','V3','Cl','Q2','Q3','ke0'].map(k=><div key={k}><dt>{k}</dt><dd>{Number(params[k]).toPrecision(4)}</dd></div>)}</dl>}
        <div className="advanced-actions"><button className="quiet-button" onClick={exportData}>{t('simpleExport')}</button>
          <label className="quiet-button backup-import">{t('simpleImport')}<input type="file" accept=".json,application/json" aria-label={t('simpleImport')} onChange={importBackup} className="backup-file"/></label>
          <button className="quiet-button" onClick={restoreOriginal}>{t('simpleRestoreOriginal')}</button>
          <button className="quiet-button" onClick={()=>saveCurves([model])}>{t('simpleSaveCurve')}</button>
          {AVAILABLE_MODELS[state.drug].length>1&&<button className="quiet-button" data-testid="compare-all" onClick={()=>saveCurves(AVAILABLE_MODELS[state.drug])}>{t('compareAll')}</button>}
        </div>
        {state.savedTraces.some(tr=>tr.calculationVersion!==CALCULATION_VERSION)&&<p className="muted">{t('legacyTracesHidden')}</p>}
        {!!matchingTraces.length&&<label><input type="checkbox" checked={showTraces} onChange={e=>setShowTraces(e.target.checked)}/>{t('simpleShowCurves')} ({matchingTraces.length})</label>}
        {visibleTraces.map(tr=><div key={tr.id}><span style={{color:tr.color}}>● </span>{tr.name} <button className="quiet-button" onClick={()=>accept({savedTraces:state.savedTraces.filter(item=>item.id!==tr.id)})}>{t('delete')}</button></div>)}
        {legacyStreams(state.events,state.drug)&&<p>{t('simpleLegacyStreams')}</p>}
        <p className="muted">{t('simpleStorageNote')}</p>
      </div></details>
      <TherapeuticReferenceModal patient={state.patient} model={model} open={referenceOpen} onClose={()=>setReferenceOpen(false)} drug={state.drug} t={t}/>
    </main></div>
  </div>;
}
