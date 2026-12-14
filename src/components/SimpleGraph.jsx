import { useMemo,useState } from 'react';
import { LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer,ReferenceLine,ReferenceArea,ReferenceDot } from 'recharts';
import CeReadout from './CeReadout';
import CeReference from './CeReference';
import {ceReference,customCeBand} from '../lib/ceReference.js';
import {ceGuide,formatCe} from '../lib/ceGuide.js';
import { clockParts } from '../lib/simpleInput.js';
import { graphContext,graphDisplayRange } from '../lib/graphContext.js';
import { DRUG_DISPLAY,DRUG_COLORS,AVAILABLE_MODELS } from '../lib/drugs.js';
import {suggestedYAxisMax,yAxisSlider,yAxisFromSlider} from '../lib/graphScale.js';
import {doseMarkers,eventDescription,markerClock} from '../lib/doseMarkers.js';
import {describeModel} from '../lib/therapeuticReferences.js';
import DoseMarkerValues from './DoseMarkerValues';
import {xAxisSlider,xAxisFromSlider} from '../lib/graphFit.js';

export default function SimpleGraph({data,drug,startTime,currentMinute,range,onRange,canCompare,bandConfig={},updateBand,savedTraces,
  events,model,delay,modelChoice,onModelChoice,patient,onSelectEvent,onFit,children,t}) {
  const display=DRUG_DISPLAY[drug]||{unit:'ng/mL',divisor:1},divisor=display.divisor||1,colors=DRUG_COLORS[drug];
  const clock=value=>{const p=clockParts(value,startTime);return p.hour+':'+p.minute;};
  const displayRange=graphDisplayRange(range);
  const xSlider=xAxisSlider(range);
  const context=graphContext({range:displayRange,startTime,currentMinute,events,drug});
  const chartData=useMemo(()=>data.map(p=>({...p,cp:p.cp/divisor,ce:p.ce==null?null:p.ce/divisor})),[data,divisor]);
  const [selection,select]=useState('peak'),[ceOnly,setCeOnly]=useState(false);
  const guide=ceGuide(chartData,displayRange,currentMinute,selection);
  const mark=guide?.marker;
  const reference=ceReference(drug,model,patient,delay,bandConfig.endpoint);
  const band=guide&&canCompare&&bandConfig.open?
    (reference.study&&!bandConfig.manual?reference.study:customCeBand(bandConfig)):null;
  const extrapolated=!!band&&band===reference.study&&reference.extrapolated;
  const selectPoint=event=>{
    if(!guide)return;
    const axis=event.currentTarget.querySelector('.recharts-xAxis .recharts-cartesian-axis-line')?.getBoundingClientRect();
    if(!axis?.width||event.clientX<axis.left||event.clientX>axis.right||event.clientY>axis.top)return;
    const fraction=(event.clientX-axis.left)/axis.width;
    select(displayRange.start+fraction*(displayRange.end-displayRange.start));
  };
  const stepPoint=event=>{
    if(!guide||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const from=mark?.time??displayRange.start;
    const time=event.key==='Home'?displayRange.start:event.key==='End'?displayRange.end:
      event.key==='ArrowLeft'?Math.ceil(from)-1:Math.floor(from)+1;
    select(Math.max(displayRange.start,Math.min(time,displayRange.end)));
  };
  const automaticMax=useMemo(()=>{
    const curves=ceOnly?chartData.filter(p=>p.time>=displayRange.start&&p.time<=displayRange.end)
      .map(p=>({ce:p.ce})):chartData;
    const comparisons=savedTraces.flatMap(trace=>trace.data.map(p=>({ce:(p.ce??p.cp)/divisor})));
    return suggestedYAxisMax([...curves,...comparisons],band);
  },[chartData,savedTraces,divisor,band?.upper,ceOnly,displayRange.start,displayRange.end]);
  const [axis,setAxis]=useState(null);
  const axisKey=[model,delay,band?.label,band?.lower,band?.upper].join('|');
  const axisMax=axis?.key===axisKey?axis.value:null;
  const setAxisMax=value=>setAxis({key:axisKey,value});
  const upper=axisMax??automaticMax,slider=yAxisSlider(automaticMax,axisMax);
  const clipped=axisMax!==null&&chartData.some(p=>p.time>=displayRange.start&&p.time<=displayRange.end&&((!ceOnly&&p.cp>upper)||p.ce>upper));
  const [chartWidth,setChartWidth]=useState(600),[selectedMarker,setSelectedMarker]=useState(null);
  const markers=doseMarkers(events,drug,displayRange,Math.max(100,chartWidth-64),currentMinute);
  const selected=markers.find(group=>group.events.some(event=>event.id===selectedMarker));
  const markerX=time=>48+(time-displayRange.start)/(displayRange.end-displayRange.start)*Math.max(0,chartWidth-64);
  const selectMarker=group=>{setSelectedMarker(group.events[0].id);const source=events.find(event=>event.id===group.events[0].sourceId);if(source)onSelectEvent?.(source);};
  return <section className="graph-panel" data-testid="simple-graph">
    <div className="graph-heading"><h2>{!ceOnly&&<span className="curve-legend"><i style={{borderColor:colors.cp}}/>Cp</span>}
      {chartData.some(p=>p.ce!=null)&&<span className="curve-legend"><i style={{borderColor:colors.ce}}/>Ce</span>}</h2><span className="muted">{display.unit}</span></div>
    <div className="graph-model">
      <label>{t('model')} <select aria-label={t('model')} data-testid="graph-model" value={modelChoice} onChange={e=>onModelChoice(e.target.value)}>
        <option value="auto">{t('graphAuto')}</option>
        {AVAILABLE_MODELS[drug].map(value=><option key={value} value={value}>{describeModel(drug,value,patient).name}</option>)}
      </select></label>
      <span className="graph-used-model" data-testid="graph-used-model">{t('graphUsingModel',{model:describeModel(drug,model,patient).name})}</span>
    </div>
    <CeReadout guide={guide} drug={drug} model={model} delay={delay} startTime={startTime} unit={display.unit}
      select={select} ceOnly={ceOnly} toggleOnly={()=>{setAxisMax(null);setCeOnly(value=>!value);}} t={t}/>
    {clipped&&<p className="graph-axis-note">{t('graphYClipped',{upper:axisMax,unit:display.unit})}</p>}
    {guide&&canCompare&&<CeReference reference={reference} settings={bandConfig} update={updateBand}
      band={band} clipped={!!band&&band.upper>upper} unit={display.unit} t={t}/>}
    <div className="graph-context" data-testid="graph-time-context">
      <p className="graph-view">{t('graphView')}: <strong>{context.start}–{context.end}</strong>
        <span> · {t('graphSpan',{minutes:Number(context.spanMinutes.toFixed(2))})}</span></p>
      <p>{t('now')}: {context.now} · {t('graphFirstDose')}: {context.firstDose??'—'}</p>
      <p className="graph-reference" title={t('graphReferenceHelp')}>{t('graphReference')}: {context.reference}</p>
    </div>
    {extrapolated&&<div className="band-origin" data-testid="band-origin">
      <b>{t('bandPediatric')}</b> {t('bandUnscaled')}
    </div>}
    <div className="graph-canvas" tabIndex={guide?0:undefined} onClick={selectPoint} onKeyDown={stepPoint}
      role="group" aria-label={guide?t('ceExplore'):t('ceCpOnly')}><ResponsiveContainer width="100%" height="100%" onResize={width=>setChartWidth(width)}>
      <LineChart data={chartData} margin={{top:12,right:16,bottom:6,left:0}}>
        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1"/>
        <XAxis dataKey="time" type="number" domain={[displayRange.start,displayRange.end]} allowDataOverflow tickFormatter={clock} tick={{fontSize:12}}/>
        <YAxis domain={[0,upper]} allowDataOverflow tick={{fontSize:12}} width={48}/>
        <Tooltip labelFormatter={value=>{const p=clockParts(value,startTime);return clock(value)+(p.day?' ('+(p.day>0?'+':'')+p.day+'d)':'');}}
          formatter={(value,name,item)=>{
            // At an instantaneous jump the tooltip reports the post-dose value.
            if(item?.payload?.edge==='before'&&(name==='Cp'||name==='Ce')){
              const after=chartData.findLast(point=>point.time===item.payload.time);
              if(after)value=after[name==='Cp'?'cp':'ce'];
            }
            return [value==null?'—':formatCe(Number(value))+' '+display.unit,name];
          }}/>
        {band&&band.lower<upper&&<ReferenceArea className="ce-band-area" y1={band.lower} y2={Math.min(upper,band.upper)}
          ifOverflow="hidden" fill="#818cf8" fillOpacity={0.24} stroke="none"
          label={(Math.min(upper,band.upper)-band.lower)/upper>.16&&chartWidth>=320?
            {value:t(band.label+(extrapolated?'AdultChart':'Chart')),position:'insideBottomRight',fontSize:11,fontWeight:600,className:'ce-band-label'}:false}/>}
        {band&&[band.lower,band.upper].map(level=><ReferenceLine key={level} y={level} stroke="#6366f1"
          strokeWidth={1.4} strokeDasharray="6 3" ifOverflow="discard"/>)}
        {!ceOnly&&<Line type="linear" dataKey="cp" name="Cp" stroke={colors.cp} strokeWidth={2} dot={false} isAnimationActive={false}/>}
        {guide&&<Line type="linear" dataKey="ce" name="Ce" stroke={colors.ce} strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false}/> }
        {savedTraces.map(trace=><Line key={trace.id} data={trace.data.map(p=>({...p,cp:p.cp/divisor,ce:p.ce==null?null:p.ce/divisor}))}
          type="linear" dataKey={trace.data.some(p=>p.ce!=null)?"ce":"cp"} name={trace.name} stroke={trace.color} strokeDasharray="5 3" dot={false} isAnimationActive={false}/>)}
        {!band&&mark&&mark.ce<=upper&&<ReferenceLine y={mark.ce} stroke={colors.ce} strokeDasharray="3 4"
          label={{value:'Ce '+formatCe(mark.ce),position:mark.time>(displayRange.start+displayRange.end)/2?'insideLeft':'insideRight',
            dy:mark.ce>upper*.9?12:-10,fill:'currentColor',fontSize:12,fontWeight:600}}/>}
        {guide?.mode==='picked'&&<ReferenceLine x={mark.time} stroke={colors.ce} strokeDasharray="2 3"/>}
        {currentMinute>=displayRange.start&&currentMinute<=displayRange.end&&<ReferenceLine x={currentMinute} stroke="#64748b" strokeDasharray="4 4"
          label={{value:t('now'),position:currentMinute>(displayRange.start+displayRange.end)/2?'insideTopRight':'insideTopLeft',fontSize:11,fill:'#64748b'}}/>}
        {guide?.nowVisible&&guide.current.ce>0&&guide.mode!=='now'&&<ReferenceDot x={guide.current.time} y={guide.current.ce}
          r={4} fill="white" stroke={colors.ce} strokeWidth={2} ifOverflow="discard" isFront/>}
        {mark&&<ReferenceDot x={mark.time} y={mark.ce} r={5} fill={colors.ce} stroke="white" strokeWidth={1.5}
          ifOverflow="discard" isFront/>}
      </LineChart>
    </ResponsiveContainer></div>
    {!!markers.length&&<div className="dose-marker-lane" data-testid="dose-marker-lane">
      <svg viewBox={'0 0 '+chartWidth+' 44'} width="100%" height="44" role="group" aria-label={t('markerLane')}>
        <line x1="48" x2={Math.max(48,chartWidth-16)} y1="2" y2="2" stroke="#cbd5e1"/>
        {markers.map((group,index)=><g key={group.id} className={'dose-marker '+(group.future?'future-marker':'')} data-marker-time={group.time}
          tabIndex="0" role="button" aria-label={group.events.map(event=>markerClock(event.time,startTime)+' '+eventDescription(event,events,patient?.weight??1,t)).join('; ')}
          onClick={()=>selectMarker(group)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectMarker(group);}}}>
          <title>{group.events.map(event=>markerClock(event.time,startTime)+' '+eventDescription(event,events,patient?.weight??1,t)).join('\n')}</title>
          <rect x={markerX(group.time)-22} y="0" width="44" height="44" fill="transparent"/>
          {group.times.map(time=><line key={time} x1={markerX(time)} x2={markerX(time)} y1="0" y2="7" stroke="#64748b"/>)}
          <path d={'M'+(markerX(group.time)-5)+',12 L'+(markerX(group.time)+5)+',12 L'+markerX(group.time)+',20 Z'}
            fill={group.future?'none':'#64748b'} stroke="#64748b"/>
          {group.events.length>1&&<text x={markerX(group.time)+8} y="21" fontSize="10" fill="#64748b">×{group.events.length}</text>}
          <text x={markerX(group.time)} y="36" textAnchor="middle" fontSize="10" fill="#64748b">{'#'+(index+1)}</text>
        </g>)}
      </svg>
      <DoseMarkerValues groups={markers} events={events} weight={patient?.weight??1} startTime={startTime} color={colors.ce} t={t}/>
      <p className="marker-help">{t('markerHint')}</p>
      {selected&&<div className="marker-inspector" aria-live="polite">{selected.events.map(event=><button type="button" className="marker-detail" key={event.id}
        onClick={()=>{const source=events.find(item=>item.id===event.sourceId);if(source)onSelectEvent?.(source);}}>
        <strong>{markerClock(event.time,startTime)}</strong> {eventDescription(event,events,patient?.weight??1,t)}
        <small>{t(event.time>currentMinute?'markerFuture':'markerEarlier')}</small>
      </button>)}</div>}
    </div>}
    {children}
    <div className="axis-controls">
    <div className="graph-range graph-y-controls" data-testid="graph-y-controls">
      <label className="range-bar"><span className="field-label">{t('graphYAxis')} <output data-testid="graph-y-limit">{Number(upper.toPrecision(3))} {display.unit}</output></span>
        <input type="range" aria-label={t('graphYAxis')} aria-valuetext={Number(upper.toPrecision(3))+' '+display.unit}
          min={slider.min} max={slider.max} step="any" value={slider.value} onChange={e=>{
            const value=yAxisFromSlider(e.target.value,slider);if(value!==null)setAxisMax(value);
          }}/>
      </label>
      <button type="button" className="quiet-button" aria-pressed={axisMax===null} onClick={()=>setAxisMax(null)}>{t('graphAuto')}</button>
    </div>
    <div className="graph-range graph-x-controls" data-testid="graph-x-controls">
      <div className="x-range-heading"><label className="field-label" htmlFor="graph-x-range">{t('simpleRange')}</label>
        <button type="button" className="quiet-button graph-fit-button" data-testid="graph-fit" title={t('graphFitHelp')} onClick={onFit}>{t('graphFit')}</button></div>
      <div className="range-bar"><input id="graph-x-range" type="range" aria-label={t('simpleRange')} min={xSlider.min} max={xSlider.max} step="0.1"
        value={xSlider.value} onChange={e=>{const next=xAxisFromSlider(e.target.value,xSlider);if(next)onRange(next);}}/></div>
    </div>
    <details className="range-details"><summary>{t('simpleExactRange')}</summary>
      <div className="range-numbers">
        <label>{t('xAxisMin')} <input type="number" aria-label={t('xAxisMin')} value={range.start} min={-1440} max={range.end-1}
          onChange={e=>{if(e.target.value!==''&&Number.isFinite(Number(e.target.value))&&Number(e.target.value)>=-1440&&Number(e.target.value)<range.end)onRange({...range,start:Number(e.target.value)});}}/></label>
        <label>{t('xAxisMax')} <input type="number" aria-label={t('xAxisMax')} value={range.end} min={1} max={1440}
          onChange={e=>{if(e.target.value!==''&&Number(e.target.value)>Math.max(0,range.start)&&Number(e.target.value)<=1440)onRange({...range,end:Number(e.target.value)});}}/></label>
      </div>
    </details>
    </div>
  </section>;
}
