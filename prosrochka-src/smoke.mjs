import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
 page.on('pageerror',e=>console.log('PAGE ERROR:',e.message));
 await page.goto('http://127.0.0.1:8765/prosrochka/',{waitUntil:'domcontentloaded'});
 // Real image, not mock LUTs.
 const png=await page.evaluate(()=>{let c=document.createElement('canvas');c.width=640;c.height=480;let g=c.getContext('2d');g.fillStyle='#ff3030';g.fillRect(0,0,320,480);g.fillStyle='#0080ff';g.fillRect(320,0,320,480);return c.toDataURL('image/png').split(',')[1]});
 await page.locator('#file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.waitForFunction(()=>!document.getElementById('original').hidden && !document.getElementById('zsave').disabled,{},{timeout:120000});
 const z=await page.evaluate(async()=>{let w=document.getElementById('zrno').contentWindow;return new Promise((resolve,reject)=>{try{w.prosSave(b=>resolve(b&&b.size))}catch(e){reject(e)}})});
 if(!z||z<1000)throw Error('Zrno JPEG export failed');
 console.log('ZRNO real WASM: image imported and JPEG exported',z);
 const frame=page.frameLocator('#zrno');
 await frame.locator('#pros-original').click();
 if(!(await frame.locator('#pros-original-image').isVisible()))throw Error('Original toggle failed');
 await frame.locator('#pros-original').click();
 const geometry=await page.evaluate(()=>{let d=document.getElementById('zrno').contentDocument,a=d.querySelector('aside'),m=d.querySelector('main'),before=m.getBoundingClientRect().top;a.scrollTop=a.scrollHeight;return {before,after:m.getBoundingClientRect().top,scrolled:a.scrollTop,translated:d.querySelector('#h-fx').textContent}});
 if(geometry.before!==geometry.after||geometry.scrolled<=0||geometry.translated!=='Эффекты')throw Error('Mobile preview or translation failed: '+JSON.stringify(geometry));
 console.log('Mobile preview remains fixed; Russian controls and original toggle passed');
 const fit=await frame.locator('#canvas').boundingBox();
 await frame.locator('#pros-full').click();
 await page.waitForTimeout(300);
 const enlarged=await frame.locator('#canvas').boundingBox();
 if(!fit||!enlarged||enlarged.height<fit.height||!(await frame.locator('#pros-zoom').isVisible()))throw Error('Full-screen preview failed');
 await frame.locator('#pros-zoom input').fill('1.5');
 await page.waitForTimeout(200);
 const zoomed=await frame.locator('#canvas').boundingBox();
 if(!zoomed||zoomed.height<enlarged.height)throw Error('Progressive zoom failed');
 await frame.locator('#pros-full').click();
 console.log('Full-frame fit and incremental zoom passed');
 await page.click('#m');
 await page.waitForFunction(()=>!!window.prosCamera,{},{timeout:60000});
 const n=await page.evaluate(async()=>{const m=window.prosCamera,sleep=ms=>new Promise(r=>setTimeout(r,ms));const until=async(fn,ms)=>{let t=Date.now();while(!fn()){if(Date.now()-t>ms)throw Error('M-Film state timeout');await sleep(100)}};const tap=async k=>{m.press(k);await sleep(80);m.release(k);await sleep(400)};let loaded=false,finished=false,developed=false,crash=false;m.addEventListener('loaded',()=>loaded=true);m.addEventListener('finished',()=>finished=true);m.addEventListener('crash',()=>crash=true);m.addEventListener('developing',e=>{if(!e.detail.a)developed=true});await sleep(4000);await tap(7);await until(()=>loaded&&!m.ui&&m.roll,30000);let count=m.roll.exposures;for(let i=0;i<count;){if(crash)throw Error('M-Film crash');let r=await m.fire();if(r==='shot')i++;else await sleep(300);await sleep(100)}await until(()=>finished&&m.ui,15000);await sleep(1500);await tap(7);await sleep(1200);if(!m.busy&&!developed)await tap(7);await until(()=>developed&&!m.busy,300000);if(crash)throw Error('M-Film crash');return [...m.card.nodes.keys()].filter(k=>/\.jpe?g$/i.test(k)&&m.card.read(k)?.length>100).length});
 if(n<1)throw Error('M-Film did not develop JPEG');
 console.log('M-FILM real WASM: developed',n,'JPEGs');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready}); 
 console.log('Service worker installed');
}finally{await browser.close()}
