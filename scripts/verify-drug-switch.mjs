// Run against a local dev server: PLAYWRIGHT_MODULE=/path/to/playwright node scripts/verify-drug-switch.mjs URL
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const base=process.argv[2]||'http://127.0.0.1:5180';
const evidence=process.env.EVIDENCE_DIR||'browser-evidence';
fs.mkdirSync(evidence,{recursive:true});
const reports=[],errors=[];
try {
  for(const width of [1280,390]) {
    const page=await browser.newPage({viewport:{width,height:width===390?844:1000}});
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base,{waitUntil:'networkidle'});
    const drug=page.locator('[data-testid="simple-dose-panel"] select').first();
    const add=async(value)=>{await page.getByTestId('dose-amount').fill(String(value));await page.getByTestId('dose-add').click();};
    const read=()=>page.evaluate(()=>({
      state:JSON.parse(localStorage.getItem('opioid_sim_data_v5')),
      model:document.querySelector('[data-testid="graph-used-model"]').textContent,
      y:document.querySelector('[data-testid="graph-y-limit"]').textContent,
      history:document.querySelector('[data-testid="simple-history"]').textContent,
      curves:[...document.querySelectorAll('.recharts-line-curve')].map(e=>({height:e.getBBox().height,path:e.getAttribute('d')}))
    }));
    await drug.selectOption('Hydromorphone');
    await add(.5);
    await page.locator('.range-details summary').click();
    await page.locator('.range-numbers input').nth(1).fill('30');
    await page.locator('[data-testid="graph-y-controls"] input').fill('2');
    const original=await read();
    await drug.selectOption('Fentanyl');
    // Drug selection retains all events and resolves its own model and Y range.
    let selected=await read();
    assert.deepEqual(selected.state.events,original.state.events);
    assert.equal(selected.state.drug,'Fentanyl');
    assert(selected.model.includes('Ginsberg'));
    assert.equal(selected.y,'1 ng/mL'); // Empty plot, comparison bands are opt-in.
    const hour=Number(await page.getByTestId('clock-hour').inputValue());
    await page.getByTestId('clock-hour').fill(String((hour+1)%24).padStart(2,'0'));
    await page.getByTestId('clock-hour').press('Tab');
    await add(50);
    const after=await read();
    await page.mouse.move(0,0);
    await page.getByTestId('simple-graph').screenshot({path:path.join(evidence,`fentanyl-${width}.png`)});
    reports.push({width,original,selected,after});
    fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({reports,errors},null,2));
    assert.equal(after.state.events.length,2);
    assert.equal(after.state.events[1].time,60);
    assert.equal(after.state.events[1].amount,50);
    assert(after.state.simDuration>60,'new Fentanyl event is beyond the simulation horizon');
    assert(after.curves.length>=2&&after.curves.every(curve=>curve.height>1),'Cp and Ce must be visible above zero');
    assert(!after.history.includes('Hydromorphone'),'history must filter by the selected drug');
    await page.getByTestId('graph-model').selectOption('Shafer (Adult)');
    await drug.selectOption('Hydromorphone');
    const returnedHydro=await read();
    assert(returnedHydro.model.includes('Balyan'));
    assert(returnedHydro.history.includes('0.5 mg'));
    assert.deepEqual(returnedHydro.state.events,after.state.events);
    await drug.selectOption('Fentanyl');
    assert((await read()).model.includes('Shafer'));
    // Saved bounds and per-drug model choices survive reload.
    await page.reload({waitUntil:'networkidle'});
    const reloaded=await read();
    assert.equal(reloaded.state.simDuration,90);
    assert(reloaded.model.includes('Shafer'));
    assert(reloaded.curves.every(curve=>curve.height>1));
    // Editing an existing dose beyond the horizon must keep it visible too.
    await page.locator('.history-edit').click();
    const editClock=await page.evaluate(()=>{
      const [h,m]=JSON.parse(localStorage.getItem('opioid_sim_data_v5')).simSettings.startTime.split(':').map(Number);
      const total=(h*60+m+120)%1440;
      return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
    });
    await page.locator('.inline-event-editor input[type="time"]').fill(editClock);
    await page.locator('.inline-event-editor input[type="time"]').press('Tab');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).events.find(e=>e.drug==='Fentanyl').time===120);
    const edited=await read();
    await page.mouse.move(0,0);
    await page.getByTestId('simple-graph').screenshot({path:path.join(evidence,`fentanyl-edited-${width}.png`)});
    fs.writeFileSync(path.join(evidence,'edit-result.json'),JSON.stringify(edited,null,2));
    assert(edited.state.simDuration>120,'edited Fentanyl event is beyond the simulation horizon');
    assert(edited.curves.every(curve=>curve.height>1));
    assert.equal(edited.state.events[1].id,reloaded.state.events[1].id);
    assert.equal(edited.state.events[1].amount,reloaded.state.events[1].amount);
    assert.deepEqual(edited.state.events[0],reloaded.state.events[0]);
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    assert.equal((await read()).state.events[1].time,60);
    assert.equal((await read()).state.simDuration,90);
    await page.getByRole('button',{name:'Redo',exact:true}).click();
    assert.equal((await read()).state.events[1].time,120);
    assert.equal((await read()).state.simDuration,150);
    // Use a separate fresh page for the original automatic-range sequence.
    const normal=await browser.newPage({viewport:{width,height:width===390?844:1000}});
    normal.on('pageerror',error=>errors.push(error.message));
    await normal.goto(base,{waitUntil:'networkidle'});
    for(const [name,amount] of [['Hydromorphone',.5],['Fentanyl',50]]) {
      await normal.locator('[data-testid="simple-dose-panel"] select').first().selectOption(name);
      await normal.getByTestId('dose-amount').fill(String(amount));
      await normal.getByTestId('dose-add').click();
      assert(await normal.locator('.recharts-line-curve').evaluateAll(es=>es.length===2&&es.every(e=>e.getBBox().height>1)));
    }
    // Infusions entered past a manual horizon also require nonzero time to flow.
    await normal.locator('.range-details summary').click();
    await normal.locator('.range-numbers input').nth(1).fill('30');
    const normalHour=Number(await normal.getByTestId('clock-hour').inputValue());
    await normal.getByTestId('clock-hour').fill(String((normalHour+1)%24).padStart(2,'0'));
    await normal.getByTestId('clock-hour').press('Tab');
    await normal.getByRole('tab',{name:'Infusion',exact:true}).click();
    await normal.getByTestId('dose-rate').fill('50');
    await normal.getByTestId('dose-add').click();
    assert.equal(await normal.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).simDuration),90);
    await normal.getByRole('button',{name:'Undo',exact:true}).click();
    assert.equal(await normal.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).simDuration),30);
    await normal.getByRole('button',{name:'Redo',exact:true}).click();
    assert.equal(await normal.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).simDuration),90);
    const pump=await normal.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).events.find(e=>e.type==='infusion'));
    await normal.locator(`[data-event-id="${pump.id}"] .history-edit`).click();
    for(const time of [180,-30]) {
      const clock=await normal.evaluate(time=>{
        const [h,m]=JSON.parse(localStorage.getItem('opioid_sim_data_v5')).simSettings.startTime.split(':').map(Number);
        const total=((h*60+m+time)%1440+1440)%1440;
        return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
      },time);
      await normal.locator('.inline-event-editor input[type="time"]').fill(clock);
      await normal.locator('.inline-event-editor input[type="time"]').press('Tab');
      await normal.waitForFunction(time=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')).events.find(e=>e.type==='infusion').time===time,time);
      const state=await normal.evaluate(()=>JSON.parse(localStorage.getItem('opioid_sim_data_v5')));
      assert(state.plotStart<=time&&state.simDuration>time);
      const moved=state.events.find(e=>e.id===pump.id);
      for(const key of ['id','rate','originalRate','originalUnit','weightAtEntry'])assert.equal(moved[key],pump[key]);
    }
    reports.at(-1).reloaded=reloaded;
    reports.at(-1).edited=edited;
    reports.at(-1).checks=['manual X expansion','Y reset on drug change','Cp/Ce visible','history filter','event preservation','per-drug models','reload','default sequence','infusion','undo/redo','bolus rescheduling','infusion rescheduling later and earlier'];
    await normal.close();await page.close();
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'results.json'),JSON.stringify({reports,errors},null,2));
  console.log(JSON.stringify({checks:reports.length,errors}));
} finally {await browser.close();}
