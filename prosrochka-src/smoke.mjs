import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try {
 const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,permissions:['camera']});
 const page=await context.newPage();page.on('pageerror',e=>console.log('PAGE ERROR:',e.message));
 async function openNav(){if(await page.locator('#zback').isVisible()){await page.locator('#zback').click();await page.locator('#topNav').waitFor({state:'visible'})}}
 async function goM(){await openNav();await page.click('#m')}
 await page.route('**/engines/mfilm/fos/mfilm.wasm',async route=>{await new Promise(r=>setTimeout(r,1500));await route.continue()});
 await page.goto('http://127.0.0.1:8765/prosrochka/',{waitUntil:'domcontentloaded'});
 if(await page.locator('#zrno').getAttribute('src'))throw Error('ZRNO loaded at launch');
 if(!(await page.locator('#update').getAttribute('href'))?.includes('recover.html'))throw Error('Update lacks native link');
 await page.click('#z');await page.locator('#zpanel').waitFor({state:'visible',timeout:1000});await goM();await page.locator('#mpanel').waitFor({state:'visible',timeout:1000});
 await page.unroute('**/engines/mfilm/fos/mfilm.wasm');console.log('Lazy ZRNO, immediate navigation during M-Film startup, independent update link');
 await page.waitForFunction(()=>document.getElementById('m').classList.contains('active')&&!!window.prosCamera,{},{timeout:60000});await page.click('#z');
 const png=await page.evaluate(()=>{let c=document.createElement('canvas');c.width=640;c.height=480;let g=c.getContext('2d');g.fillStyle='#ff3030';g.fillRect(0,0,320,480);g.fillStyle='#0080ff';g.fillRect(320,0,320,480);return c.toDataURL('image/png').split(',')[1]});
 const b=Buffer.from(png,'base64');
 await page.locator('#file').setInputFiles([{name:'test1.png',mimeType:'image/png',buffer:b},{name:'test2.png',mimeType:'image/png',buffer:b}]);
 await goM();await page.locator('#mpanel').waitFor({state:'visible',timeout:1000});await page.click('#z');await page.locator('#zpanel').waitFor({state:'visible',timeout:1000});console.log('Tabs switch while ZRNO processes photo');
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled&&document.getElementById('qselect').options.length===2,{},{timeout:120000});
 await page.locator('#zback').waitFor({state:'visible'});if(await page.locator('#topNav').isVisible()||await page.locator('#m').isVisible()||await page.locator('#zopen').isVisible())throw Error('Navigation still visible during editing');
 const z=await page.evaluate(async()=>{let w=document.getElementById('zrno').contentWindow;return new Promise(ok=>w.prosSave(b=>ok(b?.size)))});
 if(!z||z<1000)throw Error('ZRNO JPEG failed');
 const frame=page.frameLocator('#zrno');
 const compact=await page.evaluate(()=>{let d=document.getElementById('zrno').contentDocument;let rect=q=>d.querySelector(q).getBoundingClientRect();return {outer:document.getElementById('topNav').getBoundingClientRect().height,toolbar:rect('.toolbar').height,button:rect('#view button').height,engine:rect('#engine').height,stage:rect('#stage').height,compact:document.body.classList.contains('zphoto')}});
 if(!compact.compact||compact.outer!==0||compact.toolbar>38||compact.button>32||compact.engine>38||compact.stage<250)throw Error('Compact portrait layout failed '+JSON.stringify(compact));console.log('Compact photo layout',JSON.stringify(compact));
 if(await page.locator('#zthumbs button').count()!==2)throw Error('Missing thumbnails');
 await frame.locator('#mf-reel .mf-can').nth(151).waitFor({state:'attached',timeout:30000});
 if(await frame.locator('#engine button').count()!==6)throw Error('Separate M-Film mode remains');
 if(await frame.locator('#mf-reel .mf-can').count()!==152||await frame.locator('#look option').count()!==152||await frame.locator('#mf-reel [data-native=true]').count()!==148)throw Error('Merged catalog incorrect');
 const ids=await frame.locator('#look option').evaluateAll(a=>a.map(x=>x.value));if(new Set(ids).size!==152||ids.includes('PORTRA.LUT')||!ids.includes('MF_PORTRA400.LUT')||!ids.includes('GOLD17.LUT'))throw Error('Duplicate stocks or lost distinct look');
 const stripLayout=await frame.locator('#pros-mfilm-strip').evaluate(e=>({top:e.getBoundingClientRect().top,viewerBottom:document.querySelector('.viewer').getBoundingClientRect().bottom,visible:e.getBoundingClientRect().height}));
 if(stripLayout.top<stripLayout.viewerBottom-1||stripLayout.visible<50)throw Error('Film strip overlaps photo '+JSON.stringify(stripLayout));
 const waitFilm=async()=>{await page.waitForFunction(()=>{let w=document.getElementById('zrno').contentWindow;return w.prosRenderState?.state==='ready'&&w.prosRenderState.engine===0&&!document.getElementById('zsave').disabled},{},{timeout:180000})};
 const nativeSigs=new Set();
 for(const i of [0,5,147]){
   await frame.locator('#mf-reel .mf-can').nth(i).click();await waitFilm();
   nativeSigs.add(await frame.locator('#canvas').evaluate(c=>c.toDataURL()));
 }
 if(nativeSigs.size!==3)throw Error('M-Film looks identical');
 await frame.locator('#seg-grain button').nth(0).click();await waitFilm();
 const noGrain=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 await frame.locator('#seg-grain button').nth(3).click();await waitFilm();
 if(await frame.locator('#canvas').evaluate(c=>c.toDataURL())===noGrain)throw Error('Native M-Film did not respond to original ZRNO grain');
 await frame.locator('#mf-reel .mf-can').nth(20).click();await waitFilm();
 if(await frame.locator('#seg-grain button').nth(3).getAttribute('aria-pressed')!=='true')throw Error('Switching stock reset grain');
 await frame.locator('#view button').nth(1).click();await waitFilm();
 const only=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 await frame.locator('#view button').first().click();await waitFilm();
 if(await frame.locator('#canvas').evaluate(c=>c.toDataURL())===only)throw Error('Film only bypass not working');
 const jpegM=await page.evaluate(()=>new Promise(ok=>document.getElementById('zrno').contentWindow.prosSave(b=>ok(b?.size))));if(!jpegM||jpegM<1000)throw Error('M-Film JPEG failed');
 await frame.locator('#mf-reel').evaluate(e=>{let b=e.children[40],r=b.getBoundingClientRect(),v=e.getBoundingClientRect();e.scrollTo({left:e.scrollLeft+r.left+r.width/2-v.left-v.width/2,behavior:'instant'})});
 await page.waitForFunction(()=>{let w=document.getElementById('zrno').contentWindow;return w.prosRenderState?.state==='ready'&&w.prosRenderState.engine===0&&w.document.querySelector('#mf-count').textContent==='41 / 152'},{},{timeout:180000});
 await frame.locator('#engine button').nth(5).click();await frame.locator('#pros-mfilm-strip').waitFor({state:'hidden'});
 await frame.locator('#engine button').first().click();await waitFilm();
 if(await frame.locator('#seg-grain button').nth(3).getAttribute('aria-pressed')!=='true')throw Error('Settings lost between modes');
 await frame.locator('#look').selectOption('GOLD17.LUT');await waitFilm();
 if(await frame.locator('#seg-grain button').nth(3).getAttribute('aria-pressed')!=='true')throw Error('Settings lost on ZRNO original stock');
 console.log('152 unified stocks, 12 duplicate aliases, native grain, bypass, swipe, settings and JPEG verified');
 const beforeBack=await frame.locator('#canvas').evaluate(c=>c.toDataURL());await openNav();if(!await page.locator('#m').isVisible()||!await page.locator('#zopen').isVisible()||!await page.locator('#zresume').isVisible())throw Error('Back did not restore menu');await page.locator('#zresume').click();if(await page.locator('#topNav').isVisible()||await frame.locator('#canvas').evaluate(c=>c.toDataURL())!==beforeBack)throw Error('Resume lost photo or did not hide menu');console.log('Back restores all four buttons, resume retains rendered pixels');
 await frame.locator('#view button').nth(2).click();await frame.locator('#engine button').nth(5).click();await page.waitForTimeout(1000);if(await frame.locator('#view button').first().getAttribute('aria-pressed')!=='true')throw Error('VHS switch retained bypass mode');await frame.locator('#engine button').first().click();
 await frame.locator('#canvas').dblclick();
 if(await frame.locator('.app.pros-full').count())throw Error('Double tap zoom still enabled');
 await frame.locator('#pros-full').click();await frame.locator('#pros-full').click();
 await page.click('#zbatch');await page.waitForFunction(()=>document.getElementById('batchFiles').children.length===2&&!document.getElementById('zbatch').disabled,{},{timeout:180000});
 console.log('ZRNO: 2 files processed, JPEGs available, explicit zoom only');
 await frame.locator('#engine button').nth(2).click();
 const styles=frame.locator('#panel-2 select').first();if(await styles.locator('option').count()!==25)throw Error('Missing extended print styles');
 const prints=new Set();
 for(let k=7;k<25;k++){
   await styles.selectOption(String(k));await page.waitForFunction(()=>!document.getElementById('zsave').disabled,{},{timeout:90000});
   const sig=await frame.locator('#canvas').evaluate(c=>{let s=document.createElement('canvas');s.width=80;s.height=60;s.getContext('2d').drawImage(c,0,0,80,60);return s.toDataURL()});prints.add(sig);
 }
 if(prints.size!==18)throw Error('Print styles not distinct '+prints.size);
 await styles.selectOption('1');await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const classicSilk=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 await frame.getByRole('button',{name:'Расширенные',exact:true}).click();
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const advancedSilk=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 if(advancedSilk===classicSilk||!await frame.locator('#silk-palette').isVisible())throw Error('Advanced silk not active');
 await frame.locator('#silk-palette').selectOption('2');await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const changedSilk=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 if(changedSilk===advancedSilk)throw Error('Silk palette did not change pixels');
 await frame.locator('[data-silk=inks]').fill('6');await frame.locator('#silk-ink-5').waitFor({state:'visible'});
 await frame.locator('#silk-ink-0').fill('#00ff00');
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 if(await frame.locator('#silk-palette').inputValue()!=='8')throw Error('Custom palette not selected');
 await frame.locator('[data-silk=screen]').selectOption('1');await frame.locator('[data-silk=size]').fill('70');await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const rasterSilk=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 if(rasterSilk===changedSilk)throw Error('Silk raster not applied');
 const storedSilk=await frame.locator('#silk-palette').evaluate(()=>JSON.parse(localStorage.getItem('prosrochka-silk-settings-v1')));
 if(storedSilk.colors[0]!=='#00ff00'||storedSilk.inks!==6||storedSilk.size!==70)throw Error('Silk settings not persisted');
 const silkJpeg=await page.evaluate(()=>new Promise(ok=>document.getElementById('zrno').contentWindow.prosSave(b=>ok(b?.size))));
 if(!silkJpeg||silkJpeg<1000)throw Error('Advanced silk JPEG failed');
 await frame.locator('#silk-reset').click();await frame.getByRole('button',{name:'Обычные',exact:true}).click();
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 if(await frame.locator('#canvas').evaluate(c=>c.toDataURL())!==classicSilk)throw Error('Original native silk changed');
 console.log('Advanced silk custom inks, tonal separation, raster, saved settings and JPEG verified');
 await styles.selectOption('0');console.log('18 extended print modes rendered at full photo size');
 await frame.locator('#engine button').first().click();
 await frame.locator('#engine button').nth(1).click();
 const cameraStyles=frame.locator('#panel-1 select').first();
 if(await cameraStyles.locator('option').count()!==11||(await frame.locator('#engine button').nth(1).textContent())!=='Камера')throw Error('Missing replacement camera styles');
 const camSigs=new Set();
 for(let k=0;k<11;k++){
   await cameraStyles.selectOption(String(k));
   await page.waitForFunction(()=>{let s=document.getElementById('zrno').contentWindow.prosRenderState;return s?.state==='ready'&&s.engine===1&&!document.getElementById('zsave').disabled},{},{timeout:90000});
   const sig=await frame.locator('#canvas').evaluate(c=>{let s=document.createElement('canvas');s.width=80;s.height=60;s.getContext('2d').drawImage(c,0,0,80,60);return s.toDataURL()});camSigs.add(sig);
 }
 if(camSigs.size!==11)throw Error('Camera effects not distinct '+camSigs.size);
 await cameraStyles.selectOption('9');await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const eyesBefore=await frame.locator('#canvas').evaluate(c=>c.toDataURL());
 await frame.locator('#pros-eye-pick').click();
 const canvasBox=await frame.locator('#canvas').boundingBox();
 await page.mouse.click(canvasBox.x+canvasBox.width*.47,canvasBox.y+canvasBox.height*.4);
 await page.mouse.click(canvasBox.x+canvasBox.width*.53,canvasBox.y+canvasBox.height*.4);
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 if(!(await frame.locator('#pros-eye-hint').textContent()).includes('2 / 2')||(await frame.locator('#canvas').evaluate(c=>c.toDataURL()))===eyesBefore)throw Error('Red eye control failed');
 await frame.locator('#pros-eye-reset').click();
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled);
 const cameraJpeg=await page.evaluate(async()=>new Promise(ok=>document.getElementById('zrno').contentWindow.prosSave(b=>ok(b?.size))));if(!cameraJpeg||cameraJpeg<1000)throw Error('Camera JPEG failed');
 console.log('11 camera effects distinct, pupil selection and full-size JPEG verified');
 await frame.locator('#engine button').first().click();
 // Reproduce incompatible camera-sized inputs, including the reported Print failure.
 for(const [w,h] of [[1202,1601],[1601,1202],[2372,4216]]){
   const b64=await page.evaluate(([w,h])=>{let c=document.createElement('canvas');c.width=w;c.height=h;let g=c.getContext('2d'),grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#e74822');grad.addColorStop(.5,'#91ba37');grad.addColorStop(1,'#3151d3');g.fillStyle=grad;g.fillRect(0,0,w,h);g.fillStyle='#222';g.fillRect(w*.18,h*.23,w*.45,h*.46);return c.toDataURL('image/png').split(',')[1]},[w,h]);
   await openNav();await page.locator('#file').setInputFiles({name:'phone-'+w+'x'+h+'.png',mimeType:'image/png',buffer:Buffer.from(b64,'base64')});
   await page.waitForFunction(()=>!document.getElementById('zsave').disabled,{},{timeout:180000});
   const layout=await frame.locator('#canvas').evaluate(c=>{let v=c.getBoundingClientRect(),s=document.querySelector('#stage').getBoundingClientRect(),t=document.querySelector('.toolbar').getBoundingClientRect();return {canvasH:v.height,canvasW:v.width,stageH:s.height,stageW:s.width,toolbar:t.height,ratio:c.width/c.height}});if(layout.toolbar>38||layout.canvasH>layout.stageH+1||layout.canvasW>layout.stageW+1||Math.abs(layout.canvasW/layout.canvasH-layout.ratio)>.025)throw Error('Photo sizing '+JSON.stringify(layout));
   const engines=w===2372?[2,4,5]:[0,1,2,3,4,5];
   const signatures=new Map();
   for(const k of engines){
     await frame.locator('#engine button').nth(k).click();
     await page.waitForFunction(k=>{const s=document.getElementById('zrno').contentWindow.prosRenderState;return s?.state==='ready'&&s.engine===k&&!document.getElementById('zsave').disabled},k,{timeout:180000});
     const result=await page.evaluate(()=>{let d=document.getElementById('zrno').contentDocument,c=d.getElementById('canvas'),t=d.createElement('canvas');t.width=t.height=48;t.getContext('2d').drawImage(c,0,0,48,48);return {w:c.width,h:c.height,pixels:t.toDataURL(),bad:[...d.querySelectorAll('aside label')].some(l=>/^(Резкость|Цвет ореола|Sharpening|Halation colour)$/.test(l.textContent.trim()))}});
     if(result.w%4||result.h%2||result.w>3744||result.h>4096||result.bad)throw Error('Invalid aligned dimensions or camera-only control '+JSON.stringify({w:result.w,h:result.h,bad:result.bad}));
     signatures.set(k,result.pixels);
     console.log('ZRNO engine',k,'input',w,h,'output',result.w,result.h,'rendered');
   }
   if(signatures.get(2)===signatures.get(5))throw Error('Print and VHS identical output');
   if(signatures.has(0)&&signatures.get(2)===signatures.get(0))throw Error('Print did not change pixels');
 }
 await frame.locator('#engine button').first().click();
 await page.waitForFunction(()=>!document.getElementById('zsave').disabled,{},{timeout:180000});

 await openNav();await page.click('#zopen');await page.waitForFunction(()=>!document.getElementById('zshoot').disabled,{},{timeout:30000});
 await page.locator('#zzoomPresets button[data-zoom="2"]').click();if(await page.locator('#zzoomValue').textContent()!=='2×'||await page.locator('#zvideo').evaluate(v=>v.style.transform)!=='scale(2)')throw Error('ZRNO camera zoom not applied');
 await page.click('#zshoot');await page.waitForFunction(()=>!document.getElementById('zsave').disabled,{},{timeout:120000});
 console.log('ZRNO: separate camera captured and processed');
 await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await goM();await page.waitForFunction(()=>!!window.prosCamera&&!document.getElementById('mstart').disabled,{},{timeout:60000});
 if(await page.locator('#mcamera').isVisible())throw Error('Camera opened before explicit start');
 for (const viewport of [{width:320,height:568},{width:375,height:667},{width:393,height:852}]) {
   await page.setViewportSize(viewport);
   await page.locator('#msettings').click();
   await page.locator('#settingsSheet').waitFor({state:'visible'});
   const g=await page.evaluate(()=>{let s=document.getElementById('settingsSheet'),body=s.querySelector('.msheet-body'),opt=document.getElementById('moptions'),r=s.getBoundingClientRect();return {w:r.width,h:r.height,body:body.clientHeight,options:opt.getBoundingClientRect().height,selects:[...opt.querySelectorAll('select')].map(e=>e.getBoundingClientRect().height),shelf:document.getElementById('canstage').getBoundingClientRect().height,viewW:innerWidth,viewH:innerHeight}});
   if(g.h<g.viewH-2||g.w>g.viewW+1||g.body<160||g.options<180||g.selects.some(x=>x<44)||g.shelf<170)throw Error('Settings clipped: '+JSON.stringify(g));
   await page.locator('#settingsDone').click();
   await page.waitForFunction(()=>{const i=document.getElementById('shelfSample');return i?.complete&&i.naturalWidth>0&&i.style.visibility==='visible'});
   const bg=await page.locator('#shelfSample').boundingBox(),can=await page.locator('#cans').boundingBox();
   if(!bg||!can||bg.height<208||Math.abs(bg.x-can.x)>2||Math.abs(bg.y-can.y)>2||Math.abs(bg.width-can.width)>2||Math.abs(bg.height-can.height)>2)throw Error('Sample is not behind canisters');
   if(await page.locator('#samplebtn,#sampleSheet').count())throw Error('Old sample UI remains');
   await page.locator('#msettings').click();await page.locator('#settingsClose').click();
 }
 const lastFirstGroup=await page.locator('#film optgroup').first().locator('option').last().getAttribute('value');
 await page.locator('#film').selectOption(lastFirstGroup);const oldGroup=await page.locator('#mgroup').inputValue();
 const edge=await page.locator('#canstage').boundingBox();await page.mouse.click(edge.x+edge.width*.9,edge.y+edge.height*.5);if(await page.locator('#mgroup').inputValue()===oldGroup)throw Error('Shelf did not cross category boundary');
 const first=await page.locator('#shelfSample').getAttribute('src');
 await page.locator('#film').selectOption({index:1});
 await page.waitForFunction(first=>{let i=document.getElementById('shelfSample');return i.getAttribute('src')!==first&&i.complete&&i.naturalWidth>0&&i.style.visibility==='visible'},first);
 const second=await page.locator('#shelfSample').getAttribute('src');
 const rect=await page.locator('#canstage').boundingBox();
 await page.mouse.move(rect.x+rect.width*.8,rect.y+rect.height*.5);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.2,rect.y+rect.height*.5,{steps:5});await page.mouse.up();
 await page.waitForFunction(second=>{let i=document.getElementById('shelfSample');return i.getAttribute('src')!==second&&i.complete&&i.naturalWidth>0&&i.style.visibility==='visible'},second);
 console.log('M-Film: original samples behind canisters, change by select and swipe, tested at 320/375/393px');
 const g=await page.evaluate(()=>({w:document.getElementById('mpanel').clientWidth,scroll:document.getElementById('mpanel').scrollWidth,can:document.getElementById('cans').getContext('2d').getImageData(0,0,720,480).data.some(x=>x!==0)}));if(g.scroll>g.w+1||!g.can)throw Error('Film shelf layout or original canister render failed '+JSON.stringify(g));
 if(await page.locator('#ztop').isVisible())throw Error('Gallery visible in M-Film');
 if(await page.locator('#film option').count()!==148||await page.locator('#film optgroup[label="Revolog"]').count())throw Error('Film catalog incomplete');
 // Favorites: empty state must not allow loading an arbitrary film.
 await page.locator('#favoriteFilter').click();await page.locator('#favoritesEmpty').waitFor({state:'visible'});
 if(!(await page.locator('#mstart').isDisabled()))throw Error('Empty favorites can start a roll');
 await page.locator('#favoriteFilter').click();
 const favoriteA=await page.locator('#film option').nth(0).getAttribute('value'),favoriteB=await page.locator('#film option').nth(70).getAttribute('value');
 await page.locator('#film').selectOption(favoriteA);await page.locator('#favoriteStar').click();
 await page.locator('#film').selectOption(favoriteB);await page.locator('#favoriteStar').click();
 await page.locator('#favoriteFilter').click();
 if(await page.locator('#film option').count()!==2||await page.locator('#film').inputValue()!==favoriteB||await page.locator('#shelfPosition').textContent()!=='2 / 2')throw Error('Favorites filter failed');
 let shelf=await page.locator('#canstage').boundingBox();await page.mouse.click(shelf.x+shelf.width*.1,shelf.y+shelf.height*.5);
 if(await page.locator('#film').inputValue()!==favoriteA)throw Error('Favorite shelf navigation escaped filter');
 await page.locator('#favoriteFilter').click();if(await page.locator('#film option').count()!==148)throw Error('All films did not return');
 await page.reload();await goM();await page.waitForFunction(()=>!document.getElementById('favoriteFilter').disabled,{},{timeout:60000});
 await page.locator('#favoriteFilter').click();if(await page.locator('#film option').count()!==2)throw Error('Favorite films not persisted');
 await page.locator('#favoriteStar').click();if(await page.locator('#film option').count()!==1)throw Error('Removing favorite did not refresh shelf');
 await page.locator('#favoriteStar').click();await page.locator('#favoritesEmpty').waitFor({state:'visible'});
 await page.locator('#favoriteFilter').click();if(await page.locator('#film option').count()!==148)throw Error('Cannot exit empty favorites');
 console.log('M-Film favorites: filter, navigation, persistence, removal and empty state verified');

 await page.locator('#film').selectOption({label:'Lomography LomoChrome Purple'});
 await page.waitForFunction(()=>document.getElementById('shelfSample').dataset.film==='lcpurple'&&document.getElementById('shelfSample').naturalWidth>0&&document.getElementById('shelfSample').style.visibility==='visible');
 if(!(await page.locator('#filmdesc').textContent()).includes('Художественная'))throw Error('Unmeasured stock status missing');
 await page.locator('#sampleFile').setInputFiles({name:'my-preview.png',mimeType:'image/png',buffer:b});
 await page.waitForFunction(()=>{let s=document.getElementById('sampleProgress').textContent;if(s.startsWith('Ошибка')||s.startsWith('Не удалось'))throw Error(s);return document.getElementById('shelfSample').dataset.source==='custom'&&document.getElementById('shelfSample').complete&&s==='Своё фото'},{},{timeout:120000});
 const signature=await page.locator('#shelfSample').evaluate(im=>{let c=document.createElement('canvas');c.width=32;c.height=24;c.getContext('2d').drawImage(im,0,0,32,24);return c.toDataURL()});
 await page.locator('#film').selectOption({index:0});
 await page.waitForFunction(()=>{let s=document.getElementById('sampleProgress').textContent;if(s.startsWith('Ошибка')||s.startsWith('Не удалось'))throw Error(s);return document.getElementById('shelfSample').dataset.source==='custom'&&document.getElementById('shelfSample').complete&&s==='Своё фото'},{},{timeout:120000});
 const secondSig=await page.locator('#shelfSample').evaluate(im=>{let c=document.createElement('canvas');c.width=32;c.height=24;c.getContext('2d').drawImage(im,0,0,32,24);return c.toDataURL()});
 if(signature===secondSig)throw Error('Custom preview did not change with film');
 await page.reload();await goM();await page.waitForFunction(()=>{let s=document.getElementById('sampleProgress').textContent;if(s.startsWith('Ошибка')||s.startsWith('Не удалось'))throw Error(s);return document.getElementById('shelfSample').dataset.source==='custom'&&document.getElementById('shelfSample').complete&&s==='Своё фото'},{},{timeout:120000});
 await page.locator('#sampleReset').click();await page.waitForFunction(()=>document.getElementById('shelfSample').dataset.source==='original'&&document.getElementById('shelfSample').naturalWidth>0,{},{timeout:30000});
 await page.locator('#film').selectOption({label:'Lomography LomoChrome Purple'});
 console.log('Custom photo: genuine M-Film rendering, distinct film outputs, persists after reload, original restored');
 await page.locator('#msettings').click();
 await page.locator('#fxProfile').selectOption('zenit');await page.locator('#fxVolume').fill('40');await page.locator('#fxListen').click();
 await page.waitForFunction(()=>document.body.dataset.lastMechanicalSound==='shutter');
 if(await page.locator('#fxVolText').textContent()!=='40%')throw Error('Sound volume did not update');
 await page.locator('#fxMotion').uncheck();await page.locator('#fxSound').uncheck();
 await page.locator('#settingsDone').click();
 await page.click('#mstart');await page.waitForFunction(()=>!document.getElementById('shoot').disabled,{},{timeout:30000});
 const full=await page.locator('#mview').boundingBox();if(full.height<840||full.width<390)throw Error('Camera does not fill screen '+JSON.stringify(full));if(await page.locator('#cameraControls').isVisible())throw Error('Settings visible initially');await page.locator('#mCameraSettings').click();await page.locator('#cameraControls').waitFor({state:'visible'});await page.locator('#isoRead').click();if(await page.locator('#isoDial').isDisabled())throw Error('Virtual ISO blocked');
 const baseIso=await page.locator('#isoValue').textContent();
 const beforeGain=await page.locator('#mvideo').evaluate(v=>v.style.filter);
 await page.locator('#isoUp').click();await page.locator('#isoUp').click();
 const chosenIso=await page.locator('#isoValue').textContent();if(chosenIso===baseIso||await page.locator('#mvideo').evaluate(v=>v.style.filter)===beforeGain)throw Error('ISO did not change preview');
 await page.locator('#formats button[data-format="16:9"]').click();await page.locator('#formats button[data-format="4:3"]').click();await page.locator('#mCameraDone').click();if(await page.locator('#cameraControls').isVisible())throw Error('Settings did not close');
 await page.locator('#mzoomPresets button[data-zoom="2"]').click();if(await page.locator('#mzoomValue').textContent()!=='2×'||await page.locator('#mvideo').evaluate(v=>v.style.transform)!=='scale(2)')throw Error('M-Film camera zoom not applied');
 await page.click('#shoot');await page.waitForFunction(()=>window.prosCamera.roll?.shot===1&&!document.getElementById('develop').disabled,{},{timeout:60000});
 if(await page.locator('#captureFlash').isVisible()||await page.locator('#windStrip').isVisible())throw Error('Disabled animation still active');
 if(await page.evaluate(()=>window.prosCaptureMs)>700)throw Error('Shutter blocking too long');
 await page.waitForFunction(()=>document.getElementById('mCameraNotice').textContent.startsWith('Кадр сохранён'),{},{timeout:60000});
 const stored=await page.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('prosrochka-film-archive',3);r.onerror=no;r.onsuccess=()=>{let tx=r.result.transaction('drafts'),q=tx.objectStore('drafts').getAll();q.onsuccess=()=>{ok(q.result.find(d=>d.frames.length)?.frames[0]);r.result.close()};q.onerror=no}}));if(stored.blob||!stored.mediaRef)throw Error('Captured frame still embeds Blob in metadata');if(stored.zoom!==2)throw Error('Zoom not recorded in captured frame');if(String(stored.iso)!==chosenIso||!(stored.isoEV>0)||!(stored.isoGrain>1))throw Error('ISO was not recorded with frame');
 await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;function containsBlob(v){if(v instanceof Blob)return true;if(!v||typeof v!=='object'||ArrayBuffer.isView(v)||v instanceof ArrayBuffer)return false;return Object.values(v).some(containsBlob)}IDBObjectStore.prototype.put=function(value,...rest){if(['rolls','drafts','media'].includes(this.name)&&containsBlob(value))throw Error('Error preparing Blob/File data to be stored in object store');return original.call(this,value,...rest)}});
 await page.click('#mend');await page.locator('#rollPause').click();await page.waitForFunction(()=>!window.prosCamera.roll&&document.getElementById('draftCount').textContent.includes('(1)'));
 await page.reload();await goM();await page.waitForFunction(()=>!!window.prosCamera&&!document.getElementById('mstart').disabled,{},{timeout:60000});
 await page.locator('#msettings').click();if(await page.locator('#fxProfile').inputValue()!=='zenit'||await page.locator('#fxVolume').inputValue()!=='40'||await page.locator('#fxMotion').isChecked()||await page.locator('#fxSound').isChecked())throw Error('Atmosphere settings lost on reload');await page.locator('#fxMotion').check();await page.locator('#settingsDone').click();
 await page.locator('#draftsOpen').click();await page.locator('.draftResume').click();await page.waitForFunction(()=>window.prosCamera.roll?.shot===1&&!document.getElementById('shoot').disabled,{},{timeout:60000});
 if(await page.locator('#isoValue').textContent()!==chosenIso)throw Error('ISO lost on resume');
 await page.click('#shoot');await page.waitForFunction(()=>window.prosCamera.roll?.shot===2&&!document.getElementById('develop').disabled,{},{timeout:60000});
 console.log('Camera full-screen controls; paused roll persisted across reload and resumed at correct frame');
 
 // Service-worker cached resources bypass Playwright network routing. Inject a real
 // failing worker at construction instead, without touching the production code.
 await page.evaluate(()=>{
   const Real=window.Worker;window.__realWorker=Real;
   window.Worker=class extends Real{
     constructor(url,opts){
       if(String(url).includes('/develop-worker.js')){
         window.__failedWorkerStarted=true;
         const u=URL.createObjectURL(new Blob(["self.onmessage=()=>{throw Error('Injected worker crash')}"],{type:'text/javascript'}));
         super(u,opts);setTimeout(()=>URL.revokeObjectURL(u),1000);
       }else super(url,opts);
     }
   };
 });
 await page.waitForFunction(()=>document.getElementById('mCameraNotice').textContent.startsWith('Кадр сохранён'),{},{timeout:60000});
 await page.click('#mend');await page.locator('#rollDevelopNow').click();
 await page.waitForFunction(()=>window.__failedWorkerStarted,{},{timeout:60000});
 await page.locator('#draftSheet').waitFor({state:'visible',timeout:180000});
 await page.locator('.draftRecover').click();
 await page.waitForFunction(()=>{const rows=[...document.querySelectorAll('#draftBody .draftRoll')];return rows.length===2&&rows.every(r=>{const im=r.querySelector('img');return im?.complete&&im.naturalWidth>0&&!!im.getAttribute('src')})},{},{timeout:30000});
 console.log('Both recovery originals decoded from separate binary storage');
 await page.evaluate(()=>{window.Worker=window.__realWorker;delete window.__realWorker});
 await page.locator('#draftClose').click();
 await page.reload();await goM();await page.waitForFunction(()=>!!window.prosCamera,{},{timeout:60000});
 await page.locator('#draftsOpen').click();
 // Request pause as soon as the first frame actually enters the lab, independent of machine speed.
 await page.evaluate(()=>{
   const lab=document.getElementById('darkLab');
   const observer=new MutationObserver(()=>{if(!lab.hidden&&!document.getElementById('mdevelopview').hidden){observer.disconnect();document.getElementById('devPause').click()}});
   observer.observe(lab,{attributes:true,attributeFilter:['hidden']});
 });
 await page.locator('.draftDevelop').click();
 await page.locator('#draftSheet').waitFor({state:'visible',timeout:300000});
 await page.waitForFunction(()=>document.getElementById('draftBody').textContent.includes('проявлено 1'),{},{timeout:30000});
 await page.reload();await goM();await page.waitForFunction(()=>!!window.prosCamera,{},{timeout:60000});
 await page.locator('#draftsOpen').click();
 await page.evaluate(()=>{const Real=window.Worker;window.__retryCount=0;window.Worker=class extends Real{constructor(url,opts){if(String(url).includes('/develop-worker.js')&&++window.__retryCount===1){const u=URL.createObjectURL(new Blob(["self.onmessage=()=>{throw Error('First native attempt fails')}"],{type:'text/javascript'}));super(u,opts)}else super(url,opts)}}});
 await page.locator('.draftDevelop').click();await page.locator('#darkLab').waitFor({state:'visible'});
 console.log('Worker failure preserves originals; first-frame checkpoint survives pause and page reload, remaining frame resumes');
if(await page.locator('#labPreview').evaluate(c=>c.width)!==160)throw Error('Native lab preview missing');
 await page.waitForFunction(()=>document.getElementById('archiveBody').querySelectorAll('.archiveGrid [data-variant=full]').length===2&&document.getElementById('archiveBody').querySelectorAll('.archiveGrid [data-variant=white]').length===2&&!!document.querySelector('[data-variant=canister]'),{},{timeout:300000});
 const album=await page.evaluate(async()=>{const db=await new Promise((ok,no)=>{const q=indexedDB.open('prosrochka-film-archive',3);q.onsuccess=()=>ok(q.result);q.onerror=no});const read=(store,key)=>new Promise((ok,no)=>{let s=db.transaction(store).objectStore(store),q=key?s.get(key):s.getAll();q.onsuccess=()=>ok(q.result);q.onerror=no});const roll=(await read('rolls'))[0],p=roll.photos[0],fr=p.framed,can=roll.canister;const original=await read('media',p.mediaRef),border=await read('media',fr.mediaRef),png=await read('media',can.mediaRef);async function inspect(data,framed=false){let im=await createImageBitmap(new Blob([data.bytes],{type:data.type}));let c=document.createElement('canvas');c.width=im.width;c.height=im.height;let g=c.getContext('2d');g.drawImage(im,0,0);let pixel=[...g.getImageData(0,0,1,1).data];let outline=null;if(framed){const x=fr.marginX,y=fr.marginY,w=c.width-2*x,h=c.height-2*y,k=Math.max(1,Math.ceil(fr.outlinePx/2));const tone=(a,b)=>Math.max(...g.getImageData(a,b,1,1).data.slice(0,3));outline=[tone(x-k,y+Math.floor(h/2)),tone(x+w+k-1,y+Math.floor(h/2)),tone(x+Math.floor(w/2),y-k),tone(x+Math.floor(w/2),y+h+k-1)];}im.close();return {w:c.width,h:c.height,pixel,outline}}const result={full:await inspect(original),white:await inspect(border,true),png:await inspect(png),pngType:png.type,refs:!!(p.mediaRef&&fr.mediaRef&&can.mediaRef),drafts:(await read('drafts')).length};db.close();return result});if(!album.white.outline||album.white.outline.some(v=>v>100))throw Error('Missing thin black perimeter '+JSON.stringify(album.white));if(!album.refs||album.drafts!==0||album.pngType!=='image/png'||album.png.pixel[3]!==0||album.white.pixel.slice(0,3).some(v=>v<245)||Math.abs(album.white.w-album.full.w*1.6)>2||Math.abs(album.white.h-album.full.h*1.6)>2)throw Error('Print variants invalid '+JSON.stringify(album));console.log('Both full and 30% framed JPEGs; transparent original canister PNG; separate binary storage verified');
 if(await page.evaluate(()=>window.__retryCount)<2)throw Error('Failed native attempt was not retried');
 await page.waitForFunction(()=>!!document.querySelector('#archiveBody .archiveGrid img')?.getAttribute('src'));const dims=await page.locator('#archiveBody .archiveGrid img').first().evaluate(async im=>{await im.decode();return [im.naturalWidth,im.naturalHeight]});if(Math.max(...dims)<640)throw Error('High quality development too small '+dims);
 console.log('M-Film: original high-quality JPEG',dims);
 await page.locator('#archiveBody .archiveGrid img').first().click();await page.locator('#photoSheet').waitFor({state:'visible'});await page.locator('#photoWhiteView').click();if(await page.locator('#photoWhiteView').getAttribute('aria-pressed')!=='true')throw Error('White print viewer unavailable');await page.locator('#photoFullView').click();await page.locator('#photoNext').click();if(!(await page.locator('#photoTitle').textContent()).includes('2/2'))throw Error('Frame navigation failed');await page.locator('#photoClose').click();
 await page.click('#archiveBack');await page.locator('.archiveRoll').waitFor();if(await page.locator('.archiveRoll').count()!==1)throw Error('Roll grouping failed');
 await page.reload();await goM();await page.waitForFunction(()=>!!window.prosCamera,{},{timeout:60000});await page.click('#prints');await page.locator('.archiveRoll').waitFor();if(await page.locator('.archiveRoll').count()!==1)throw Error('Archive persistence failed');
 await page.locator('.rollOpen').click();await page.locator('#archiveBody .archiveGrid img').first().waitFor();await page.locator('#archiveBody .archiveGrid img').first().click();await page.locator('#photoZR').click();await page.waitForFunction(()=>document.getElementById('qselect').options.length===1&&!document.getElementById('zsave').disabled,{},{timeout:180000});await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await goM();await page.click('#prints');await page.locator('.rollOpen').click();await page.locator('.archiveRollActions button').waitFor();page.once('dialog',d=>d.accept());await page.locator('.archiveRollActions button').click();await page.waitForFunction(()=>document.getElementById('qselect').options.length===2&&!document.getElementById('zsave').disabled,{},{timeout:180000});await page.waitForFunction(()=>!document.getElementById('m').disabled,{},{timeout:180000});await goM();await page.click('#prints');await page.locator('.rollDelete').waitFor();page.once('dialog',d=>d.accept());await page.locator('.rollDelete').click();await page.waitForFunction(()=>!document.querySelector('.archiveRoll'));console.log('Archive persisted after reload and can be deleted');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready});console.log('Service worker installed');
}finally{await browser.close()}
