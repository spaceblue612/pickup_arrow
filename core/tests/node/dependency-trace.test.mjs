import {test} from 'node:test';
import assert from 'node:assert/strict';
import {longestDependencyTrace} from '../../contracts/dependency-trace.mjs';
test('longest paths include all tied branches and omit shorter prerequisites',()=>{
 const ids=['A','B','C','D','E','F'];
 const graph={A:[],B:['A'],C:['A'],D:['B','C','E'],E:[],F:['E']};
 assert.deepEqual(longestDependencyTrace(ids,graph),{ids:['A','B','C','D'],levels:{A:1,B:2,C:2,D:3}});
 assert.deepEqual(graph.D,['B','C','E']);
});
test('independent equal chains, empty graphs, and cycles are explicit',()=>{
 assert.deepEqual(longestDependencyTrace(['A','B','C','D'],{A:[],B:['A'],C:[],D:['C']}).ids,['A','B','C','D']);
 assert.deepEqual(longestDependencyTrace([],{}),{ids:[],levels:{}});
 assert.deepEqual(longestDependencyTrace(['A','B'],{}),{ids:['A','B'],levels:{A:1,B:1}});
 assert.deepEqual(longestDependencyTrace(['A','B','C'],{A:['B'],B:['A'],C:[]}),{ids:[],levels:{}});
});
test('large dependency chains do not recurse or enumerate exponentially many paths',()=>{
 const ids=Array.from({length:12000},(_,i)=>String(i));
 const graph=Object.fromEntries(ids.map((id,i)=>[id,i?[ids[i-1]]:[]]));
 const result=longestDependencyTrace(ids,graph);
 assert.equal(result.ids.length,12000);assert.equal(result.levels['11999'],12000);
});

test('ranked paths cap the output at ten and preserve distinct completed branches', async()=>{
 const {rankDependencyPaths}=await import('../../contracts/dependency-trace.mjs');
 const trunk=['A','B','C','D','E'];
 const leaves=Array.from({length:15},(_,i)=>`L${i}`);
 const ids=[...trunk,...leaves];
 const graph=Object.fromEntries(trunk.map((id,i)=>[id,i?[trunk[i-1]]:[]]));
 for(const leaf of leaves)graph[leaf]=['E'];
 const paths=rankDependencyPaths(ids,graph);
 assert.equal(paths.length,10);assert.ok(paths.every(path=>path.connections===5&&path.ids.length===6));
 assert.deepEqual(paths[0].ids,['A','B','C','D','E','L0']);
 assert.equal(new Set(paths.map(path=>JSON.stringify(path.ids))).size,10);
});
test('redundant dependency shortcuts and path prefixes do not consume the ranking',async()=>{
 const {rankDependencyPaths}=await import('../../contracts/dependency-trace.mjs');
 const ids=['A','B','C','D','E','F','G','H'];
 const graph=Object.fromEntries(ids.map((id,i)=>[id,ids.slice(0,i)]));
 assert.deepEqual(rankDependencyPaths(ids,graph),[{ids,connections:7}]);
 assert.deepEqual(rankDependencyPaths(['A','B','C','D'],{A:[],B:['A'],C:['A'],D:['A','B','C']}),[
  {ids:['A','C','D'],connections:2},{ids:['A','B','D'],connections:2},
 ]);
 assert.deepEqual(rankDependencyPaths(['A','B'],{A:['B'],B:['A']}),[]);
});
test('ranking handles exponentially branching routes and long chains without expanding all routes',async()=>{
 const {rankDependencyPaths}=await import('../../contracts/dependency-trace.mjs');
 const ids=['R'],graph={R:[]};let previous=['R'];
 for(let i=0;i<22;i++){
  const level=[`A${i}`,`B${i}`];for(const id of level){ids.push(id);graph[id]=[...previous];}previous=level;
 }
 const paths=rankDependencyPaths(ids,graph);
 assert.equal(paths.length,10);assert.ok(paths.every(path=>path.connections===22));
 assert.equal(new Set(paths.map(path=>path.ids.join(','))).size,10);
 const chain=Array.from({length:6000},(_,i)=>String(i));
 const chainGraph=Object.fromEntries(chain.map((id,i)=>[id,i?[chain[i-1]]:[]]));
 assert.equal(rankDependencyPaths(chain,chainGraph)[0].connections,5999);
});
