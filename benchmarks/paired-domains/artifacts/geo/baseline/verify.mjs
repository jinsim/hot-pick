import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const {argv: [command, ...args]} = JSON.parse(readFileSync('runner.json'));
const polygon = (...coordinates) => ({type:'Polygon', coordinates});
const multi = (...coordinates) => ({type:'MultiPolygon', coordinates});
const feature = geometry => ({type:'Feature', properties:{}, geometry});
const outer = [[0,0],[10,0],[10,10],[0,10],[0,0]];
const hole = [[3,3],[3,7],[7,7],[7,3],[3,3]];
const second = [[20,0],[24,0],[22,4],[20,0]];
const base = {point:[1,1], geometry:polygon(outer,hole)};
let count = 0;
function check(input, expected) {
  const result = spawnSync(command,args,{input:JSON.stringify(input),encoding:'utf8'});
  assert.ifError(result.error);
  if (expected === undefined) {
    assert.ok(result.status > 0, JSON.stringify(input));
    assert.equal(result.stdout,'');
  } else {
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{inside:expected},JSON.stringify(input));
  }
  count++;
}

for (const [point, expected] of [
  [[1,1],true], [[12,4],false], [[4,4],false], [[0,0],true], [[3,3],true],
  [[10,5],true], [[5,7],true], [[-1,3],false], [[1,7],true]
]) check({...base,point},expected);
for (const [outerBoundary,holeBoundary,outerExpected,holeExpected] of [
  ['include','include',true,true], ['include','exclude',true,false],
  ['exclude','include',false,true], ['exclude','exclude',false,false]
]) {
  for (const [point, expected] of [
    [[0,0],outerExpected], [[5,10],outerExpected], [[3,7],holeExpected],
    [[7,5],holeExpected], [[5,5],false], [[2,2],true]
  ]) check({...base,point,outerBoundary,holeBoundary},expected);
}
for (const geometry of [multi([outer,hole],[second]),feature(multi([outer,hole],[second]))]) {
  for (const [point,expected] of [[[22,1],true],[[21,2],true],[[15,1],false],[[4,6],false]]) {
    check({geometry,point},expected);
  }
}
check({geometry:feature(polygon(outer.toReversed(),hole.toReversed())),point:[1,1]},true);
const concave = polygon([[0,0],[4,0],[4,1],[1,1],[1,4],[0,4],[0,0]]);
check({geometry:concave,point:[2,2]},false);
check({geometry:concave,point:[0.5,2]},true);
for (const unit of [2 ** 1000, Number.MIN_VALUE]) {
  const geometry = polygon([[0,0],[4*unit,0],[0,4*unit],[0,0]]);
  for (const [x,y,expected] of [[1,1,true],[2,2,true],[3,2,false]]) {
    check({geometry,point:[x*unit,y*unit]},expected);
  }
  check({geometry,point:[2*unit,2*unit],outerBoundary:'exclude'},false);
}
for (const point of [null,{},[],[1],[1,2,3],['1',2]]) check({...base,point});
for (const geometry of [null,feature(null),{type:'Point',coordinates:[0,0]},
  polygon(),multi(),polygon([]),multi([]),multi([outer],[]),
  polygon(outer,[[0,0],[1,1],[0,0]]),polygon(outer.slice(0,-1)),
  polygon([[0,0],[1,'2'],[1,0],[0,0]])]) check({...base,geometry});
for (const field of ['outerBoundary','holeBoundary']) {
  for (const invalid of [false,null,'yes']) check({...base,[field]:invalid});
}
console.log(count + ' CLI checks passed');
