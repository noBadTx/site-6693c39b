// Browser checks against the real candidate. Does not substitute recognition.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const base=process.argv[2];
if(!base||/(^|\.)audio2text\.co$/.test(new URL(base).hostname))throw Error('Supply a local or preview candidate URL');
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
const output='.cache/desk-ui';
await mkdir(output,{recursive:true});
// Known frame count, real WAV decoding: the clock must never round this to zero.
const frames=6788,rate=16000,wav=Buffer.alloc(44+frames*2);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*2,40);
for(let i=0;i<frames;i++)wav.writeInt16LE(Math.round(Math.sin(i/rate*440*2*Math.PI)*9000),44+i*2);
const results=[];
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'networkidle'});
  const desk=page.locator('form.desk'),zone=page.locator('.desk-input');
  const file=page.locator('input[type=file]');
  await page.waitForFunction(()=>document.querySelector('#source-file')?.getAttribute('aria-selected')==='true');
  assert.equal(await page.locator('h1').first().innerText(),'Audio to Text');
  assert.equal(await desk.locator('textarea').count(),0);
  assert.equal(await desk.locator('input[type=radio]:visible').count(),0);
  assert.equal(await page.locator('#speech-model').inputValue(),'tiny');
  assert.equal(await page.locator('#recording-language').inputValue(),'en');
  const metrics=await desk.evaluate(el=>{
   const style=s=>getComputedStyle(el.querySelector(s));const button=el.querySelector('button[type=submit]');
   return {zone:el.querySelector('.desk-input').getBoundingClientRect().width,zoneHeight:el.querySelector('.desk-input').getBoundingClientRect().height,
    gap:style('.source-choice').gap,settingsGap:style('.desk-settings').gap,buttonWidth:button.getBoundingClientRect().width,buttonHeight:button.getBoundingClientRect().height,
    overflow:document.documentElement.scrollWidth>innerWidth};
  });
  assert.equal(metrics.gap,width<700?'8px':'26px');assert.equal(metrics.settingsGap,'16px');
  assert.ok(metrics.zoneHeight>=184);assert.ok(metrics.buttonHeight>=49);assert.equal(metrics.overflow,false);
  let chooserCount=0;page.on('filechooser',()=>chooserCount++);
  await file.setInputFiles({name:'short.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('.desk-upload-target')?.textContent.includes('00:00.424'));
  await page.waitForFunction(()=>!document.querySelector('.desk-player input[type=range]')?.disabled);
  const range=zone.locator('input[type=range]');
  assert.ok(Math.abs(Number(await range.getAttribute('max'))-frames/rate)<0.002);
  assert.match(await zone.innerText(),/00:00\.424/);
  // Stay inside the rounded border; its transparent corner belongs to the page.
  for(const position of [{x:12,y:12},{x:metrics.zone-12,y:12},{x:12,y:(await zone.boundingBox()).height-12},{x:metrics.zone-12,y:(await zone.boundingBox()).height-12}]){
   const before=chooserCount;await zone.click({position});await page.waitForTimeout(60);assert.equal(chooserCount,before+1,'A border corner opens one file chooser');
  }
  const before=chooserCount;await zone.locator('.desk-upload-target strong').click();await page.waitForTimeout(60);assert.equal(chooserCount,before+1);
  const source=await zone.locator('audio').getAttribute('src');
  const untouched=chooserCount;
  await zone.getByRole('button',{name:'Play',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.05);
  await page.waitForFunction(()=>document.querySelector('audio').ended);
  assert.ok(Number(await range.inputValue())>0.4);assert.equal(chooserCount,untouched,'Playback cannot open the picker');
  await range.fill('0.15');assert.equal(chooserCount,untouched,'Seek cannot open the picker');
  await file.setInputFiles({name:'invalid.wav',mimeType:'audio/wav',buffer:Buffer.from('not audio')});
  await page.waitForFunction(()=>document.querySelector('[role=status]')?.textContent.includes('valid'));
  assert.equal(await zone.locator('audio').getAttribute('src'),source,'Invalid replacement preserves the input');
  await page.locator('#source-file').focus();await page.keyboard.press('End');
  await page.waitForFunction(()=>document.querySelector('#source-microphone').getAttribute('aria-selected')==='true');
  assert.equal(await zone.locator('audio').count(),0);
  await zone.click({position:{x:12,y:12}});assert.equal(await zone.getByRole('button',{name:'Start recording',exact:true}).count(),1);
  await page.locator('#source-microphone').focus();await page.keyboard.press('Home');
  await page.waitForFunction(()=>document.querySelector('#source-file').getAttribute('aria-selected')==='true');
  await desk.screenshot({path:`${output}/${width}-idle.png`});
  await file.setInputFiles({name:'short.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('.desk-upload-target')?.textContent.includes('00:00.424'));
  await desk.screenshot({path:`${output}/${width}-short.png`});
  assert.deepEqual(errors,[]);results.push({width,metrics,result:'passed',audio:'synthetic 6788-frame WAV, native decode/playback; recognition not tested'});
  await page.close();
 }
 await writeFile(`${output}/results.json`,JSON.stringify(results,null,2));
 console.log(JSON.stringify(results,null,2));
}finally{await browser.close()}
