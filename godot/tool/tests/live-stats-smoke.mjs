import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
export async function runLiveStats({page,until,click,store,window,directory}) {
  const saved=await store.load();
  const draft=saved.stages.at(-1).candidates[0].versions.at(-1).draft;
  const expected=await page(`window.arrowEditor.boardStats(${JSON.stringify(draft.stage)})`);
  assert.equal(expected.ok,true);
  await page(`document.querySelector('#stage-stats-tab').click()`);
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='solvable'`);
  const value=key=>page(`document.querySelector('[data-metric="${key}"]').textContent`);
  assert.equal(await value('removable'),`${expected.value.removable}개`);
  assert.equal(await value('maxLength'),`${expected.value.maxLength}칸`);
  assert.equal(await value('dependencyDepth'),`${expected.value.dependencyDepth}회`);
  assert.equal(await page(`document.querySelector('#stage-basic-panel').hidden`),true);
  await page(`document.querySelector('[data-testid="dependency-paths"]').open=true`);
  assert.equal(await page(`document.querySelector('[aria-label="경로 최소 연결 수"]').value`),'5');
  assert.equal(await page(`document.querySelectorAll('[data-path-rank]').length`),0);
  const setThreshold=async value=>{
    await page(`(()=>{const input=document.querySelector('[aria-label="경로 최소 연결 수"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'${value}');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  };
  await setThreshold(2);
  await until(`document.querySelectorAll('[data-path-rank]').length===${expected.value.rankedPaths.filter(path=>path.connections>=2).length}`);
  await page(`document.querySelector('[data-path-rank="1"]').click()`);
  await until(`document.querySelector('[data-path-rank="1"]').getAttribute('aria-pressed')==='true'`);
  assert.deepEqual(await page(`[...document.querySelectorAll('svg.editable-board [data-stats-highlight]')].map(node=>node.dataset.arrowId).sort()`),[...expected.value.rankedPaths[0].ids].sort());
  assert.equal(await page(`document.querySelector('[data-highlight-toggle="dependencyDepth"]').getAttribute('aria-pressed')`),'false');
  await page(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  await writeFile(path.join(directory,'ranked-dependency-paths.png'),(await window.webContents.capturePage()).toPNG());
  await setThreshold(5);
  await until(`document.querySelectorAll('svg.editable-board [data-stats-highlight]').length===0`);
  assert.equal(await page(`document.querySelectorAll('[data-path-rank]').length`),0);
  await page(`document.querySelector('[data-testid="dependency-paths"]').open=false`);
  const originalShapes = await page(`[...document.querySelectorAll('svg.editable-board [data-arrow-id] polyline')].map(node=>node.getAttribute('points'))`);
  for (const kind of ['removable','blockedRatio','dependencyDepth']) {
    await page(`document.querySelector('[data-highlight-toggle="${kind}"]').click()`);
    await until(`document.querySelector('[data-highlight-toggle="${kind}"]').getAttribute('aria-pressed')==='true'`);
    assert.deepEqual(await page(`[...document.querySelectorAll('svg.editable-board [data-stats-highlight]')].map(node=>node.dataset.arrowId).sort()`), [...expected.value.highlights[kind]].sort());
    assert.equal(await page(`document.querySelector('[data-highlight-toggle="removable"]').getAttribute('aria-pressed')`),kind==='removable'?'true':'false');
    if (kind === 'dependencyDepth') {
      assert.deepEqual(await page(`Object.fromEntries([...document.querySelectorAll('[data-stats-depth]')].map(node=>[node.dataset.arrowId,Number(node.dataset.statsDepth)]))`),expected.value.depthLevels);
      assert.equal(await page(`[...document.querySelectorAll('.stats-depth-label rect')].every(node=>Number(node.getAttribute('x'))>=0&&Number(node.getAttribute('y'))>=0&&Number(node.getAttribute('x'))+30<=${draft.stage.grid_size[0]*40})`),true,'depth labels remain inside board boundaries');
      await page(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
      await writeFile(path.join(directory,'live-stats-depth-highlight.png'),(await window.webContents.capturePage()).toPNG());
    }
    const color={removable:'#75e0a7',blockedRatio:'#ff646e',dependencyDepth:'#ffc466'}[kind];
    assert.equal(await page(`[...document.querySelectorAll('svg.editable-board [data-stats-highlight] polyline')].every(node=>node.getAttribute('stroke')==='${color}')`),true);
  }
  assert.deepEqual(await page(`[...document.querySelectorAll('svg.editable-board [data-arrow-id] polyline')].map(node=>node.getAttribute('points'))`),originalShapes);
  await page(`document.querySelector('[data-highlight-toggle="dependencyDepth"]').click()`);
  await until(`document.querySelectorAll('svg.editable-board [data-stats-highlight]').length===0`);
  await page(`document.querySelector('[data-highlight-toggle="removable"]').click()`);
  // Keep the chosen tab across automatic placement mode and back to manual editing.
  await click('자동 배치');
  assert.equal(await page(`document.querySelector('#stage-stats-tab').getAttribute('aria-selected')`),'true');
  assert.equal(await page(`document.querySelector('[data-testid="live-board-stats"]').dataset.state`),'solvable');
  await page(`(()=>{window.__statsConfirm=window.confirm;window.confirm=()=>true})()`);
  await page(`document.querySelector('[data-testid="placement-settings-generate"]').click()`);
  await until(`!document.querySelector('[data-testid="placement-settings-generate"]').disabled && document.querySelectorAll('svg.editable-board [data-arrow-id]').length>${draft.stage.arrows.length}`);
  const generatedCount=await page(`document.querySelectorAll('svg.editable-board [data-arrow-id]').length`);
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='solvable' && document.querySelector('[data-metric="arrowCount"]').textContent==='${generatedCount}개'`);
  await click('↶ 실행 취소');
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='solvable' && document.querySelector('[data-metric="arrowCount"]').textContent==='${draft.stage.arrows.length}개'`);
  await page(`(()=>{window.confirm=window.__statsConfirm;delete window.__statsConfirm})()`);
  await click('화살 배치');
  assert.equal(await page(`document.querySelector('#stage-stats-tab').getAttribute('aria-selected')`),'true');
  await page(`document.querySelector('[data-highlight-toggle="blockedRatio"]').click()`);
  await until(`document.querySelectorAll('svg.editable-board [data-stats-highlight]').length===${expected.value.highlights.blockedRatio.length}`);
  // Deletion and undo must refresh without pressing manual validation.
  await page(`document.querySelector('[data-arrow-id="ARROW-FIXTURE"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  // Select with trusted pointer events using a real body position.
  const pos=await page(`(()=>{const m=document.querySelector('svg.editable-board').getScreenCTM(),p=new DOMPoint((11-.5)*40,(8-.5)*40).matrixTransform(m);return{x:Math.round(p.x),y:Math.round(p.y)}})()`);
  window.webContents.sendInputEvent({type:'mouseDown',...pos,button:'left',clickCount:1});
  window.webContents.sendInputEvent({type:'mouseUp',...pos,button:'left',clickCount:1});
  await until(`document.querySelector('main').dataset.selectedArrow==='ARROW-FIXTURE'`);
  await click('화살표 삭제 (실행 취소 가능)');
  await until(`document.querySelectorAll('svg.editable-board [data-arrow-id]').length===${draft.stage.arrows.length-1}`);
  assert.equal(await page(`document.querySelectorAll('svg.editable-board [data-stats-highlight]').length`),0,'editing clears the old highlight');
  // Current values cannot remain visible while a new board is pending.
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='loading'`);
  assert.equal(await value('removable'),'—');
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='solvable' && document.querySelector('[data-metric="removable"]').textContent==='${expected.value.removable-1}개'`);
  await click('↶ 실행 취소');
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='solvable' && document.querySelector('[data-metric="removable"]').textContent==='${expected.value.removable}개'`);
  await store.queue;
  assert.deepEqual(await store.load(),saved,'live statistics never write candidate versions');
  await page(`document.querySelector('.live-stats-more').open=true;new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  await writeFile(path.join(directory,'live-board-stats.png'),(await window.webContents.capturePage()).toPNG());
  // Empty unfinished boards remain inspectable and do not falsely claim a completed puzzle.
  await click('자동 배치');
  await page(`document.querySelector('[data-testid="clear-target-arrows"]').click()`);
  await until(`document.querySelector('[data-testid="live-board-stats"]').dataset.state==='empty'`);
  assert.equal(await page(`document.querySelector('[data-highlight-toggle="removable"]').disabled`),true);
  assert.equal(await value('removable'),'0개');assert.equal(await value('maxLength'),'0칸');
  return {rankedPaths:true,minimumThreshold:true,metricHighlights:true,deepestTrace:true,automaticRefresh:true,generationRefresh:true,undoRefresh:true,tabPersistence:true,emptyBoard:true,readOnly:true};
}
