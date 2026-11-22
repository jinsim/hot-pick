import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const {argv} = JSON.parse(readFileSync('runner.json'));
const shell = [[0,0],[12,0],[12,12],[0,12],[0,0]];
const hole = [[2,2],[4,2],[4,4],[2,4],[2,2]];
const triangle = [[6,6],[10,6],[8,10],[6,6]];
const polygon = (...coordinates) => ({type:'Polygon', coordinates});
const multi = (...coordinates) => ({type:'MultiPolygon', coordinates});
const feature = geometry => ({type:'Feature', properties:{}, geometry});
const geometry = polygon(shell, hole, triangle);
let valid = 0, invalid = 0;
function check(input, expected) {
  const run = spawnSync(argv[0], argv.slice(1), {input: JSON.stringify(input), encoding:'utf8'});
  if (run.error) throw run.error;
  if (expected === undefined) {
    assert.ok(run.status > 0, JSON.stringify(input));
    assert.equal(run.stdout, '');
    invalid++;
  } else {
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), {inside:expected}, JSON.stringify(input));
    valid++;
  }
}
for (const outerBoundary of ['include','exclude']) {
  for (const holeBoundary of ['include','exclude']) {
    for (const [point,expected] of [
      [[1,1],true], [[5,3],true], [[-1,0],false], [[3,3],false], [[8,8],false],
      [[0,7],outerBoundary === 'include'], [[12,12],outerBoundary === 'include'],
      [[3,2],holeBoundary === 'include'], [[7,8],holeBoundary === 'include'],
      [[8,10],holeBoundary === 'include']
    ]) check({geometry, point, outerBoundary, holeBoundary}, expected);
  }
}
for (const point of [[0,7],[2,2]]) check({geometry,point},true);
const island = [[20,20],[25,20],[25,25],[20,25],[20,20]];
const islands = multi(geometry.coordinates,[island]);
for (const [point,expected] of [[[22,21],true],[[15,15],false],[[3,3],false],[[5,3],true]]) {
  check({geometry:feature(islands), point},expected);
}
check({geometry:feature(polygon(shell.toReversed(),hole.toReversed())),point:[3,3]},false);
const concave = polygon([[0,0],[5,0],[5,1],[1,1],[1,5],[0,5],[0,0]]);
check({geometry:concave,point:[2,2]},false);
check({geometry:concave,point:[0.5,3]},true);
for (const size of [1e300,1e-300]) {
  const shape = polygon([[0,0],[size,0],[0,size],[0,0]]);
  for (const [factor,expected] of [[0.25,true],[0.5,true],[0.75,false]]) {
    check({geometry:shape,point:[size*factor,size*factor]},expected);
  }
  check({geometry:shape,point:[size/2,size/2],outerBoundary:'exclude'},false);
}
for (const bad of [null,{},[],{type:'Point'},feature(null),multi(),multi([]),polygon(),polygon([]),
  polygon([[0,0],[0,1],[0,0]]),polygon(shell.slice(0,-1)),multi([shell],[[]]),
  polygon(shell,[[0,0],[0,null],[2,2],[0,0]])]) check({geometry:bad,point:[1,1]});
for (const point of [null,[1],[1,2,3],['0',1],{}]) check({geometry,point});
for (const key of ['outerBoundary','holeBoundary']) {
  for (const value of [null,'invalid',false]) check({geometry,point:[1,1],[key]:value});
}
console.log(valid + ' expected containment results and ' + invalid + ' invalid-input rejections passed');
