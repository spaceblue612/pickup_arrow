import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { LiveBoardStats } from '../src/live-board-stats.mjs';
const settings={godot:process.env.ARROW_GODOT||'godot',project:fileURLToPath(new URL('../../core/',import.meta.url)),timeoutMs:15000};
const stage=()=>({id:'STAGE-001',grid_size:[10,6],blocked_cells:[],arrows:[
 {id:'A',head_cell:[1,1],cells:[[1,1],[2,1]],direction:'LEFT'},
 {id:'B',head_cell:[4,1],cells:[[4,1],[5,1]],direction:'LEFT'},
]});
test('live statistics use the entire current board and count connections rather than nodes',async()=>{
 const service=new LiveBoardStats(), board=stage(), before=structuredClone(board);
 const first=await service.inspect(board,settings);
 assert.equal(first.status,'solvable');assert.equal(first.removable,1);assert.equal(first.blockedRatio,.5);
 assert.deepEqual(first.highlights.removable,['A']);assert.deepEqual(first.highlights.blockedRatio,['B']);assert.deepEqual(first.highlights.dependencyDepth,['A','B']);assert.deepEqual(first.depthLevels,{A:1,B:2});assert.deepEqual(first.rankedPaths,[{ids:['A','B'],connections:1}]);
 assert.equal(first.dependencyDepth,1);assert.equal(first.similarity,1);assert.equal(first.maxLength,2);
 board.arrows.push({id:'C',head_cell:[7,1],cells:[[7,1],[8,1]],direction:'LEFT'});
 const next=await service.inspect(board,settings);
 assert.deepEqual(next.highlights.dependencyDepth,['A','B','C']);assert.deepEqual(next.depthLevels,{A:1,B:2,C:3});assert.deepEqual(next.rankedPaths,[{ids:['A','B','C'],connections:2}]);
 assert.equal(next.dependencyDepth,2);assert.equal(next.removable,1);assert.equal(next.blockedRatio,2/3);
 assert.deepEqual(board.arrows.slice(0,2),before.arrows);
 board.arrows=[];
 const empty=await service.inspect(board,settings);
 assert.equal(empty.status,'empty');assert.equal(empty.removable,0);assert.equal(empty.maxLength,0);
 assert.equal(empty.dependencyDepth,0);assert.equal(empty.similarity,null);assert.equal(empty.occupancy,0);
 service.cancel();
});
test('unsolvable and invalid intermediate boards have explicit status and no fabricated depth',async()=>{
 const service=new LiveBoardStats(),board=stage();
 board.arrows=[{id:'A',head_cell:[3,2],cells:[[3,2],[2,2]],direction:'RIGHT'},{id:'B',head_cell:[6,2],cells:[[6,2],[7,2]],direction:'LEFT'}];
 const cycle=await service.inspect(board,settings);
 assert.equal(cycle.status,'unsolvable');assert.equal(cycle.removable,0);assert.equal(cycle.blockedRatio,1);assert.equal(cycle.dependencyDepth,null);assert.deepEqual(cycle.highlights.blockedRatio,['A','B']);assert.deepEqual(cycle.highlights.dependencyDepth,[]);
 board.arrows[0].cells[1]=[6,2];
 const invalid=await service.inspect(board,settings);
 assert.equal(invalid.status,'invalid');assert.equal(invalid.removable,null);assert.equal(invalid.similarity,null);assert.ok(invalid.errors.length>0);assert.deepEqual(invalid.highlights,{removable:[],blockedRatio:[],dependencyDepth:[]});
 service.cancel();
});
test('a newer request cancels an older job without returning stale statistics',async()=>{
 const pending=[],hosts=[];
 const service=new LiveBoardStats({createHost:()=>{
  const host={cancelled:false,cancel(){this.cancelled=true;},run(){return new Promise(resolve=>pending.push(resolve));}};
  hosts.push(host);return host;
 },measure:async()=>({local_parallel_ratio:1})});
 const old=service.inspect(stage(),settings);
 const rejected=assert.rejects(old,/이전 판/);
 const current=service.inspect(stage(),settings);
 assert.equal(hosts[0].cancelled,true);
 const response={validation:{valid:true,errors:[]},analysis:{available_arrow_ids:['A'],solution_status:'solved',dependency_depth:2}};
 pending[1](response);assert.equal((await current).removable,1);
 pending[0](response);await rejected;
});
