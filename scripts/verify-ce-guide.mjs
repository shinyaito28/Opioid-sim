import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {preview} from 'vite';
import {DRUG_LIST,DRUG_DISPLAY,getPKParameters} from '../src/lib/drugs.js';
import {getBestModel} from '../src/lib/therapeuticReferences.js';
import {simulateConcentration,processEvents} from '../src/lib/solver.js';
import {formatCe} from '../src/lib/ceGuide.js';
import {markerClock} from '../src/lib/doseMarkers.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const live=process.argv.includes('--production');
const server=live?null:await preview({preview:{host:'127.0.0.1',port:4192,open:false}});
const base=live?'https://opioid-sim.vercel.app/':server.resolvedUrls.local[0];
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:890},hasTouch:width===390,serviceWorkers:'block'});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const ui=id=>page.getByTestId(id);
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')));
    await page.clock.setFixedTime(new Date(2026,11,14,23,54,0));
    await page.goto(base);
    if(width===390)await ui('language-ja').click();
    for(const drug of DRUG_LIST){
      await page.locator('.drug-select select').selectOption(drug);
      await ui('dose-amount').fill('1');
      await ui('dose-add').click();
      const saved=await state(),events=saved.events.filter(e=>e.drug===drug);
      assert.equal(events.length,1);
      const params=getPKParameters(drug,getBestModel(drug,saved.patient.age),saved.patient,saved.pkOptions);
      if(!params.ke0){
        await ui('ce-unavailable').waitFor();
        assert.equal(await ui('band-toggle').count(),0);
        assert.equal(await ui('ce-guide').count(),0);
        assert.equal(await page.locator('.graph-canvas .recharts-line-curve').count(),1);
        continue;
      }
      const sim=simulateConcentration(processEvents(events,saved.simDuration),params,saved.simDuration,drug,0,true);
      const unit=DRUG_DISPLAY[drug],peak=Math.max(...sim.map(p=>p.ce))/unit.divisor;
      await ui('ce-peak').waitFor();
      await ui('ce-delay-note').waitFor();
      assert.equal(await ui('ce-peak').locator('strong').textContent(),formatCe(peak)+' '+unit.unit);
      const canvas=page.locator('.graph-canvas');
      await canvas.locator('.recharts-reference-dot').first().waitFor();
      await ui('ce-only').click();
      assert.equal(await canvas.locator('.recharts-line-curve').count(),1);
      await canvas.scrollIntoViewIfNeeded();
      const axis=await canvas.locator('.recharts-xAxis .recharts-cartesian-axis-line').boundingBox();
      const x=axis.x+axis.width*0.6,y=axis.y-75;
      if(width===390)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
      const picked=ui('ce-picked');
      const slot=70; // [-5,120] at 60%
      assert.equal(await picked.locator('strong').textContent(),formatCe(sim.find(p=>p.time===slot).ce/unit.divisor)+' '+unit.unit);
      assert.ok((await picked.innerText()).includes(markerClock(slot,saved.simSettings.startTime)));
      await canvas.press('ArrowRight');
      assert.ok((await picked.innerText()).includes(markerClock(slot+1,saved.simSettings.startTime)));
      await ui('ce-now').click();
      assert.equal(await ui('ce-now').getAttribute('aria-pressed'),'true');
      await ui('ce-peak').click();
      assert.deepEqual((await state()).events,saved.events);
      await ui('band-toggle').click();
      const pediatricBands={Fentanyl:['1.2–2'],Hydromorphone:['2.8–4','3.4–5.5'],Morphine:['7–10.6','35.8–60.7']};
      if(pediatricBands[drug]){
        const [first,second]=pediatricBands[drug];
        await ui('band-origin').waitFor();
        assert.match(await ui('band-origin').innerText(),/成人研究|Adult data/);
        assert.ok((await ui('graph-band-note').innerText()).includes(first+' ng/mL'));
        await canvas.locator('.ce-band-area').waitFor();
        assert.equal(await ui('graph-model').inputValue(),'auto');
        if(process.env.EVIDENCE_DIR){
          await page.mouse.move(0,0);
          await ui('simple-graph').screenshot({path:process.env.EVIDENCE_DIR+'/Pediatric-'+drug+'-'+width+'.png'});
        }
        if(second){
          await ui('band-heat').click();
          assert.ok((await ui('graph-band-note').innerText()).includes(second+' ng/mL'));
          await ui('band-ventilation').click();
          assert.ok((await ui('graph-band-note').innerText()).includes(first+' ng/mL'));
        }
        assert.equal(await ui('ce-peak').locator('strong').textContent(),formatCe(peak)+' '+unit.unit);
        assert.deepEqual(await state(),saved);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await ui('band-custom').click();
      }else assert.equal(await ui('band-study').count(),0);
      assert.equal(await ui('band-origin').count(),0);
      assert.equal(await ui('band-lower').inputValue(),'');
      await ui('band-lower').fill('2');
      await ui('band-upper').fill('1');
      assert.equal(await ui('graph-band-note').count(),0);
      await ui('band-lower').fill('0.2');
      const area=canvas.locator('.ce-band-area');
      await area.waitFor();
      assert.ok((await ui('graph-band-note').innerText()).includes('0.2–1 '+unit.unit));
      assert.deepEqual(await state(),saved);
      await ui('band-upper').fill('');
      assert.equal(await area.count(),0);
      await ui('band-upper').fill('1');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    await page.locator('.drug-select select').selectOption('Fentanyl');
    await page.clock.setFixedTime(new Date(2026,11,14,23,55,0));
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await ui('ce-now').getByText('23:55').waitFor();
    assert.ok((await ui('ce-now').textContent()).includes('↗'));
    await ui('graph-band-note').waitFor();
    const eye=page.locator('.topbar-button[aria-pressed][aria-label]').last();
    await eye.click();
    assert.equal(await ui('graph-band-note').count(),0);
    const age=async years=>{
      await ui('patient-toggle').click();
      await page.locator('.patient-grid input').first().fill(years);
      await page.locator('.patient-done').click();
    };
    await age('50');
    const showStudy=async (expected,name)=>{
      await ui('band-toggle').click();
      assert.equal(await ui('band-study').getAttribute('aria-pressed'),'true');
      assert.equal(await ui('band-origin').count(),0);
      assert.ok((await ui('graph-band-note').innerText()).includes(expected+' ng/mL'));
      const area=page.locator('.ce-band-area');
      await area.waitFor();
      const rect=await area.boundingBox();
      assert.ok(rect.height>0);
      const [lo,hi]=expected.split('–').map(Number);
      const max=parseFloat(await ui('graph-y-limit').textContent());
      const axis=await page.locator('.graph-canvas .recharts-yAxis .recharts-cartesian-axis-line').boundingBox();
      assert.ok(Math.abs(rect.height-axis.height*(hi-lo)/max)<1);
      assert.ok(Math.abs(rect.y-axis.y-axis.height*(1-hi/max))<1);
      await page.locator('.ce-reference a').waitFor();
      if(process.env.EVIDENCE_DIR){
        await page.mouse.move(0,0);
        await ui('simple-graph').screenshot({path:process.env.EVIDENCE_DIR+'/'+name+'-'+width+'.png'});
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    };
    await ui('ce-only').click();
    await showStudy('1.2–2','Fentanyl');
    await ui('graph-y-controls').locator('input').press('Home');
    await page.locator('.ce-reference .graph-axis-note').waitFor();
    assert.equal(await page.locator('.ce-band-area').count(),0);
    await ui('graph-y-controls').locator('button').click();
    await page.locator('.ce-band-area').waitFor();
    await ui('band-custom').click();
    assert.equal(await ui('band-lower').inputValue(),'');
    assert.equal(await page.locator('.ce-band-area').count(),0);
    await ui('band-study').click();
    for(const [drug,heat,vent] of [['Hydromorphone','3.4–5.5','2.8–4'],['Morphine','35.8–60.7','7–10.6']]){
      await page.locator('.drug-select select').selectOption(drug);
      await ui('ce-only').click();
      await ui('ce-delay').selectOption('legacy');
      await ui('band-toggle').click();
      assert.ok((await ui('graph-band-note').innerText()).includes(vent+' ng/mL'));
      await ui('ce-delay').selectOption('heat');
      await showStudy(heat,drug+'-heat');
      await ui('ce-delay').selectOption('ventilation');
      await showStudy(vent,drug);
    }
    await age('16');
    assert.equal(await page.locator('.ce-band-area').count(),0);
    await ui('band-toggle').click();
    await ui('band-origin').waitFor();
    await page.locator('.ce-band-area').waitFor();
    await ui('graph-model').selectOption('Anand (2008) Neonate');
    await ui('band-toggle').click();
    await ui('band-origin').waitFor();
    await ui('band-heat').click();
    assert.ok((await ui('graph-band-note').innerText()).includes('35.8–60.7 ng/mL'));
    await page.reload();
    assert.equal(await ui('band-toggle').getAttribute('aria-expanded'),'false');
    assert.deepEqual(errors,[]);
    console.log('PASS',width,DRUG_LIST.length,'drugs, guides, units, clock rollover, Cp-only, custom and study bands, pediatric extrapolation labels and endpoint switching, stable input');
    await page.context().close();
  }
} finally {
  await browser?.close();
  if(server)await new Promise(resolve=>server.httpServer.close(resolve));
}
