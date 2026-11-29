import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const work=new URL('./work/',import.meta.url);
await writeFile(new URL('before.html',work),'<!doctype html><video src="input.mkv" muted playsinline></video>');
const browser=await chromium.launch({channel:'chrome'});
try{
 const result={browser:browser.version()};
 for(const [key,file] of [['before','before.html'],['after','player.html']]){
  const page=await browser.newPage();await page.goto(new URL(file,work).href);let issue=null;
  try{await page.locator('video').evaluate(v=>v.play());await page.waitForFunction(()=>{const v=document.querySelector('video');return v.ended||v.error;},null,{timeout:10000});}catch(e){issue=e.name;}
  result[key]=await page.locator('video').evaluate(v=>({ended:v.ended,error:v.error?.code||null,duration:Number.isFinite(v.duration)?v.duration:null,width:v.videoWidth,height:v.videoHeight,decoded_frames:v.getVideoPlaybackQuality().totalVideoFrames}));
  if(issue)result[key].play_exception=issue;await page.close();
 }
 if(!result.after.ended||result.after.error||!result.after.width||!result.after.height||result.after.decoded_frames<=0)throw Error('Output video did not decode and play to completion');
 await writeFile(new URL('./playback.json',import.meta.url),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{await browser.close();}
