// Run with node unity/tooling/author-v1.mjs. Keep the original tutorial.
import { readFileSync, writeFileSync } from 'node:fs'
const path = new URL('../Assets/Resources/stages.json', import.meta.url)
const first = JSON.parse(readFileSync(path, 'utf8')).stages[0]
if (first.id !== 'FIRST-LETTER') throw Error('Missing tutorial')
const goals = [
  'all','all','count','ink','red',
  'ink','blue ink','count red','red ink','all',
  'parcel','parcel count','parcel ink','parcel blue','parcel red',
  'seal','seal ink','seal parcel','picture','picture ink',
  'exit','exit red','picture seal','exit parcel','exit seal',
  'ink','red count','parcel ink','picture red','exit ink',
  'parcel','parcel','picture','seal'
]
const limits = [12, 13, 15, 17, 19]
let seed = 315
const pick = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n
const dirs = [[1,0], [0,1], [-1,0], [0,-1]]
function make(n) {
  const w = n < 6 ? 7 : n < 16 ? 8 : 9
  const h = w + 2, arrows = [], used = new Set()
  const inside = ([x,y]) => x>0 && x<=w && y>0 && y<=h
  const step = ([x,y],d) => [x+dirs[d][0],y+dirs[d][1]]
  // Insert in reverse solution order. Every new head has an unobstructed ray.
  for(let i=0; i<4000 && arrows.length < (n<6?11:n<16?16:21); i++) {
    let d = pick(4), head = [1+pick(w),1+pick(h)], ray = new Set()
    for(let p=step(head,d);inside(p);p=step(p,d)) ray.add(String(p))
    if([...ray].some(k=>used.has(k))) continue
    const cells = [], length = 2+pick(4)
    let p=head, b=(d+2)%4
    while(cells.length<length && inside(p) && !used.has(String(p)) &&
      !ray.has(String(p)) && !cells.some(q=>String(q)===String(p))) {
      cells.push(p)
      if(cells.length>1 && pick(2)) b=(b+1+2*pick(2))%4
      p=step(p,b)
    }
    if(cells.length<2) continue
    cells.forEach(q=>used.add(String(q)))
    arrows.unshift({id:'a'+arrows.length, head_cell:head, direction:['RIGHT','DOWN','LEFT','UP'][d], cells})
  }
  return {id:'wind-'+n,grid_size:[w,h],arrows}
}
const stages = goals.map((g,i)=>{
  const stage = i===0 ? first : make(i+1)
  const [w,h] = stage.grid_size
  const list=stage.arrows
  if(list.length<9) throw Error(stage.id)
  const limit=limits[i-25]??0
  const tags=list.map((a,j)=>({
    id:a.id, red:j%2===0, ink:1+(j+i)%3,
    kind:g.includes('seal') && j===1?'key':g.includes('seal') && j===7?'lock':
      g.includes('parcel') && [4,8,11].includes(j)?'ribbon':''
  }))
  stage.mission={limit,tags,goals:g.split(' ').map(type=>({
    type, need:({count:i<5?6:10,ink:i<5?5:10,blue:4,red:i<5?4:5})[type]??1
  })),row:Math.ceil(h/2),col:Math.ceil(w/2)}
  return stage
})
writeFileSync(path,JSON.stringify({schema_version:1,stages},(k,v)=>v,2)
 .replace(/\[\s+(\d+),\s+(\d+)\s+\]/g,'[$1, $2]')
 .replace(/\{\s+"id": "[^"]+",\s+"(red|head_cell)"[^{}]+\}/g,m=>m.replace(/\s+/g,' '))+'\n')
