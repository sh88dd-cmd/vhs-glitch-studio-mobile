import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try {
 const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,permissions:['camera']});
 const page=await context.newPage();page.on('pageerror',e=>console.log('PAGE ERROR:',e.message));
 await page.goto('http://127.0.0.1:8765/prosrochka/',{waitUntil:'domcontentloaded'});
 const png=await page.evaluate(()=>{let c=document.createElement('canvas');c.width=640;c.height=480;let g=c.getContext('2d');g.fillStyle='#ff3030';g.fillRect(0,0,320,480);g.fillStyle='#0080ff';g.fillRect(320,0,320,480);return c.toDataURL('image/png').split(',')[1]});
 const b=Buffer.from(png,'base64');
 await page.locator('#file').setInputFiles([{name:'test1.png',mimeType:'image/png',buffer:b},{name:'test2.png',mimeType:'image/png',buffer:b}]);
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled&&document.getElementById('qselect').options.length===2,{},{timeout:120000});
 const z=await page.evaluate(async()=>{let w=document.getElementById('zrno').contentWindow;return new Promise(ok=>w.prosSave(b=>ok(b?.size)))});
 if(!z||z<1000)throw Error('ZRNO JPEG failed');
 const frame=page.frameLocator('#zrno');
 if(await page.locator('#zthumbs button').count()!==2)throw Error('Missing thumbnails');
 await frame.locator('#view button').nth(2).click();await frame.locator('#engine button').nth(5).click();await page.waitForTimeout(1000);if(await frame.locator('#view button').first().getAttribute('aria-pressed')!=='true')throw Error('VHS switch retained bypass mode');await frame.locator('#engine button').first().click();
 await frame.locator('#canvas').dblclick();
 if(await frame.locator('.app.pros-full').count())throw Error('Double tap zoom still enabled');
 await frame.locator('#pros-full').click();await frame.locator('#pros-full').click();
 await page.click('#zbatch');await page.waitForFunction(()=>document.getElementById('batchFiles').children.length===2&&!document.getElementById('zbatch').disabled,{},{timeout:180000});
 console.log('ZRNO: 2 files processed, JPEGs available, explicit zoom only');
 await page.click('#zopen');await page.waitForFunction(()=>!document.getElementById('zshoot').disabled,{},{timeout:30000});
 await page.click('#zshoot');await page.waitForFunction(()=>!document.getElementById('zsave').disabled,{},{timeout:120000});
 console.log('ZRNO: separate camera captured and processed');
 await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await page.click('#m');await page.waitForFunction(()=>!!window.prosCamera&&!document.getElementById('mstart').disabled,{},{timeout:60000});
 if(await page.locator('#mcamera').isVisible())throw Error('Camera opened before explicit start');
 for (const viewport of [{width:320,height:568},{width:375,height:667},{width:393,height:852}]) {
   await page.setViewportSize(viewport);
   await page.locator('#msettings').click();
   await page.locator('#settingsSheet').waitFor({state:'visible'});
   const g=await page.evaluate(()=>{let s=document.getElementById('settingsSheet'),body=s.querySelector('.msheet-body'),opt=document.getElementById('moptions'),r=s.getBoundingClientRect();return {w:r.width,h:r.height,body:body.clientHeight,options:opt.getBoundingClientRect().height,selects:[...opt.querySelectorAll('select')].map(e=>e.getBoundingClientRect().height),shelf:document.getElementById('canstage').getBoundingClientRect().height,viewW:innerWidth,viewH:innerHeight}});
   if(g.h<g.viewH-2||g.w>g.viewW+1||g.body<160||g.options<180||g.selects.some(x=>x<44)||g.shelf<170)throw Error('Settings clipped: '+JSON.stringify(g));
   await page.locator('#settingsDone').click();
   await page.locator('#samplebtn').click();
   await page.locator('#sampleSheet').waitFor({state:'visible'});
   const im=await page.locator('#sample').boundingBox();if(!im||im.width<200)throw Error('Sample collapsed');
   await page.locator('#sampleDone').click();
   await page.locator('#msettings').click();await page.locator('#settingsClose').click();
 }
 console.log('M-Film: settings and sample are separate full-height screens; shelf stays at least 170px at 320/375/393px widths');
 const g=await page.evaluate(()=>({w:document.getElementById('mpanel').clientWidth,scroll:document.getElementById('mpanel').scrollWidth,can:document.getElementById('cans').getContext('2d').getImageData(0,0,720,480).data.some(x=>x!==0)}));if(g.scroll>g.w+1||!g.can)throw Error('Film shelf layout or original canister render failed '+JSON.stringify(g));
 if(await page.locator('#ztop').isVisible())throw Error('Gallery visible in M-Film');
 if(await page.locator('#film option').count()<68)throw Error('Film catalog incomplete');
 await page.click('#mstart');await page.waitForFunction(()=>!document.getElementById('shoot').disabled,{},{timeout:30000});
 await page.click('#shoot');await page.waitForFunction(()=>window.prosCamera.roll?.shot===1&&!document.getElementById('develop').disabled,{},{timeout:60000});await page.click('#shoot');await page.waitForFunction(()=>window.prosCamera.roll?.shot===2&&!document.getElementById('develop').disabled,{},{timeout:60000});
 
 page.once('dialog',d=>d.accept());await page.click('#mend');
 await page.waitForFunction(()=>document.getElementById('archiveBody').querySelectorAll('.archiveGrid img').length>0,{},{timeout:300000});
 const dims=await page.locator('#archiveBody .archiveGrid img').first().evaluate(async im=>{await im.decode();return [im.naturalWidth,im.naturalHeight]});if(Math.max(...dims)<640)throw Error('High quality development too small '+dims);
 console.log('M-Film: original high-quality JPEG',dims);
 await page.locator('#archiveBody .archiveGrid img').first().click();await page.locator('#photoSheet').waitFor({state:'visible'});await page.locator('#photoNext').click();if(!(await page.locator('#photoTitle').textContent()).includes('2/2'))throw Error('Frame navigation failed');await page.locator('#photoClose').click();
 await page.click('#archiveBack');await page.locator('.archiveRoll').waitFor();if(await page.locator('.archiveRoll').count()!==1)throw Error('Roll grouping failed');
 await page.reload();await page.click('#m');await page.waitForFunction(()=>!!window.prosCamera,{},{timeout:60000});await page.click('#prints');await page.locator('.archiveRoll').waitFor();if(await page.locator('.archiveRoll').count()!==1)throw Error('Archive persistence failed');
 await page.locator('.rollOpen').click();await page.locator('#archiveBody .archiveGrid img').first().waitFor();await page.locator('#archiveBody .archiveGrid img').first().click();await page.locator('#photoZR').click();await page.waitForFunction(()=>document.getElementById('qselect').options.length===1&&!document.getElementById('zsave').disabled,{},{timeout:180000});await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await page.click('#m');await page.click('#prints');await page.locator('.rollOpen').click();await page.locator('.archiveRollActions button').waitFor();page.once('dialog',d=>d.accept());await page.locator('.archiveRollActions button').click();await page.waitForFunction(()=>document.getElementById('qselect').options.length===2&&!document.getElementById('zsave').disabled,{},{timeout:180000});await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await page.click('#m');await page.click('#prints');await page.locator('.rollDelete').waitFor();page.once('dialog',d=>d.accept());await page.locator('.rollDelete').click();await page.waitForFunction(()=>!document.querySelector('.archiveRoll'));console.log('Archive persisted after reload and can be deleted');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready});console.log('Service worker installed');
}finally{await browser.close()}
