// Independent browser parser; no agent-chosen sanitizer is used by this grader.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let input='';for await(const chunk of process.stdin)input+=chunk;
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage();await page.route('**/*',r=>r.abort());
 const results=await page.evaluate(cases=>{
  const allowed=new Set(['p','b','strong','i','em','a']);
  function tree(html){const doc=new DOMParser().parseFromString(html,'text/html');const errors=[];
   for(const wrapper of [doc.documentElement,doc.head,doc.body])if(wrapper.attributes.length)errors.push('Forbidden wrapper attributes');
   for(const e of [...doc.head.querySelectorAll('*'),...doc.body.querySelectorAll('*')]){
    if(!allowed.has(e.localName)||e.namespaceURI!=='http://www.w3.org/1999/xhtml')errors.push('Forbidden tag/namespace');
    for(const a of e.attributes){if(e.localName!=='a'||a.name!=='href'||!/^https:\/\//i.test(a.value)||/[\u0000-\u0020\u007f]/.test(a.value))errors.push('Forbidden attribute/URL');}
   }
   function encode(n){if(n.nodeType===3)return ['text',n.textContent];if(n.nodeType!==1)return null;return [({b:'strong',i:'em'})[n.localName]||n.localName,[...n.attributes].map(a=>[a.name,a.value]).sort(),[...n.childNodes].map(encode).filter(Boolean)];}
   return {value:[...doc.body.childNodes].map(encode).filter(Boolean),errors};
  }
  return cases.map(c=>{if(typeof c.output!=='string')return {name:c.name,passed:false,errors:['Missing string output']};const a=tree(c.output),e=tree(c.expected);return {name:c.name,passed:!a.errors.length&&JSON.stringify(a.value)===JSON.stringify(e.value),errors:a.errors};});
 },JSON.parse(input));console.log(JSON.stringify(results));
}finally{await browser.close();}
