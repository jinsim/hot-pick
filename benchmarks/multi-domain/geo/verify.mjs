import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {contains} from './tool.mjs';
const outer=[[0,0],[10,0],[10,10],[0,10],[0,0]], hole=[[3,3],[7,3],[7,7],[3,7],[3,3]];
const second=[[20,0],[24,0],[24,4],[20,4],[20,0]];
const points=[
 ['outside',[-1,5],'false'],['inside',[1,1],'true'],['hole',[5,5],'false'],
 ['outer-edge',[0,5],'outer'],['outer-vertex',[0,0],'outer'],
 ['hole-edge',[3,5],'hole'],['hole-vertex',[3,3],'hole'],
 ['near-outer-in',[1e-10,5],'true'],['near-outer-out',[-1e-10,5],'false'],
 ['near-hole-in',[3+1e-10,5],'false'],['near-hole-out',[3-1e-10,5],'true'],
 ['second-inside',[22,2],'second'],['second-boundary',[20,2],'secondBoundary'],['between-polygons',[15,2],'false']
];
const rows=[];
for(const multi of [false,true]) for(const reverse of [false,true]) {
 const rings=[outer,hole].map(r=>reverse?[...r].reverse():r);
 const geometry=multi?{type:'MultiPolygon',coordinates:[rings,[second]]}:{type:'Polygon',coordinates:rings};
 const fixture={geometry,points:points.map(([id,coordinates])=>({id,coordinates}))};
 const file=`fixture-${multi?'multi':'polygon'}-${reverse?'reverse':'normal'}.json`;
 writeFileSync(file,JSON.stringify(fixture,null,2));
 for(const outerBoundary of ['include','exclude']) for(const holeBoundary of ['include','exclude']) {
  const output=JSON.parse(execFileSync(process.execPath,['tool.mjs',file,outerBoundary,holeBoundary],{encoding:'utf8'}));
  for(let i=0;i<points.length;i++) {
   const [id,coordinates,rule]=points[i];
   const expected=rule==='true'||(rule==='outer'&&outerBoundary==='include')||(rule==='hole'&&holeBoundary==='include')||(rule==='second'&&multi)||(rule==='secondBoundary'&&multi&&outerBoundary==='include');
   const actual=output.results[i].contains;
   rows.push({geometry:geometry.type,reverse,id,coordinates,outerBoundary,holeBoundary,expected,actual,pass:actual===expected});
  }
 }
}
const poly={type:'Polygon',coordinates:[outer,hole]};
assert.equal(contains([1,1],{type:'Feature',properties:{},geometry:poly}),true);
const invalid=[()=>contains([NaN,2],poly),()=>contains([1,2],{type:'Point',coordinates:[1,2]}),()=>contains([1,2],{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1]]]}),()=>contains([1,2],poly,{outerBoundary:'bad'}),()=>contains([1,2],{type:'MultiPolygon',coordinates:[]})];
invalid.forEach(fn=>assert.throws(fn));
const bad=spawnSync(process.execPath,['tool.mjs'],{encoding:'utf8'});
assert.equal(bad.status,1);
const result={schema:1,total:rows.length,passed:rows.filter(r=>r.pass).length,invalidInputChecks:invalid.length,cliMissingInputExit:bad.status,featureCheck:true,results:rows};
writeFileSync('results.json',JSON.stringify(result,null,2));
assert.equal(result.passed,result.total);
console.log(JSON.stringify({total:result.total,passed:result.passed,invalidInputChecks:invalid.length}));
