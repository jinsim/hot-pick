import inside from './.hot-pick/sources/rowanwins__point-in-polygon-hao/938b2be31d326c52c8f6cffbbb1c59bae4d609bc/src/index.js';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
function position(p) {if (!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)) throw new Error('Expected finite [longitude, latitude]');}
export function contains(point, input, {outerBoundary='include',holeBoundary='include'}={}) {
  position(point);
  for (const value of [outerBoundary,holeBoundary]) if (!['include','exclude'].includes(value)) throw new Error('Boundary option must be include or exclude');
  const geometry=input?.type==='Feature'?input.geometry:input;
  if (!geometry||!['Polygon','MultiPolygon'].includes(geometry.type)) throw new Error('Expected Polygon or MultiPolygon geometry or Feature');
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  if (!Array.isArray(polygons)||!polygons.length) throw new Error('Empty geometry');
  for (const polygon of polygons) {
    if (!Array.isArray(polygon)||!polygon.length) throw new Error('Empty polygon');
    for (const ring of polygon) {
      if (!Array.isArray(ring)||ring.length<4) throw new Error('Ring requires at least four positions');
      ring.forEach(position);
      const first=ring[0],last=ring.at(-1);
      if(first[0]!==last[0]||first[1]!==last[1]) throw new Error('Ring must be closed');
    }
  }
  return polygons.some(polygon=>{
    const value=inside(point,polygon);
    if(value!==0) return value===true;
    if(inside(point,[polygon[0]])===0) return outerBoundary==='include';
    return holeBoundary==='include';
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [file,outerBoundary='include',holeBoundary='include']=process.argv.slice(2);
    if(!file) throw new Error('Usage: node tool.mjs INPUT.json [include|exclude outer] [include|exclude hole]');
    const input=JSON.parse(readFileSync(file,'utf8'));
    const results=input.points.map(p=>({id:p.id,coordinates:p.coordinates,contains:contains(p.coordinates,input.geometry,{outerBoundary,holeBoundary})}));
    console.log(JSON.stringify({outerBoundary,holeBoundary,results},null,2));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
