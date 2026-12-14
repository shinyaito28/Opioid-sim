import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestedYAxisMax,yAxisSlider,yAxisFromSlider} from '../src/lib/graphScale.js';

test('Auto Y upper limits include curves and the displayed reference band',()=>{
  assert.equal(suggestedYAxisMax([],null),1);
  assert.equal(suggestedYAxisMax([{cp:10,ce:3}],null),11);
  assert.equal(suggestedYAxisMax([{cp:1,ce:null}],{upper:5}),5.5);
});

test('Y bar stays positive, monotonic and centered on each drug display scale',()=>{
  for(const automatic of [.01,.5,5,100,10000]){
    const slider=yAxisSlider(automatic);
    assert.equal(slider.value,Math.sqrt(automatic));assert.equal(slider.lower,automatic/20);assert.equal(slider.upper,automatic*5);
    let previous=0;
    for(let index=0;index<=100;index++){
      const value=yAxisFromSlider(String(slider.min+(slider.max-slider.min)*index/100),slider);
      assert(value>0&&Number.isFinite(value)&&value>=previous);previous=value;
    }
    assert.equal(yAxisFromSlider(String(slider.value),slider),automatic);
    for(const raw of ['', '0', '-1', 'NaN', 'Infinity'])assert.equal(yAxisFromSlider(raw,slider),null);
  }
});

test('manual limit remains representable when data changes, while a new drug starts with Auto',()=>{
  const manual=yAxisSlider(100,1);
  assert.equal(manual.value,1);assert.equal(manual.lower,1);
  assert.equal(yAxisFromSlider(String(manual.value),manual),1);
  const auto=yAxisSlider(.5,null);
  assert.equal(auto.value,Math.sqrt(.5));assert.equal(yAxisFromSlider(String(auto.value),auto),.5);
  assert(Number.isFinite(suggestedYAxisMax([{cp:Number.MAX_VALUE,ce:null}],null)));
});
