// 无头 Chrome 逐帧渲染 → ffmpeg 编码
const puppeteer=require('puppeteer-core');
const fs=require('fs'), path=require('path');
const CHROME=process.env.RAIL_CHROME;
if(!CHROME) throw new Error('请设置 RAIL_CHROME 为本机 Chrome / Chromium 可执行文件路径');
const URL_=process.env.RAIL_RENDER_URL||'http://127.0.0.1:17801/';

async function settle(page,ms=7000){
  await page.evaluate(async(ms)=>{
    const map=window.__map;
    const t0=performance.now();
    await new Promise(res=>{
      let done=false;
      const fin=()=>{ if(done)return; done=true; res(); };
      const tick=()=>{
        if(map.areTilesLoaded()&&map.loaded()) return fin();
        if(performance.now()-t0>ms) return fin();
        setTimeout(tick,18);
      };
      tick();
    });
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  },ms);
}

(async()=>{
  const mode=process.argv[2]||'frame';
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',
    args:[...(process.platform==='darwin'?['--use-angle=metal']:[]),'--enable-gpu','--hide-scrollbars',
          '--force-device-scale-factor=1','--window-size=1920,1080','--disable-lcd-text','--font-render-hinting=none',
          '--autoplay-policy=no-user-gesture-required'],
    defaultViewport:{width:1920,height:1080,deviceScaleFactor:1},protocolTimeout:900000});
  try {
  const page=await browser.newPage();
  page.on('pageerror',e=>console.log('[pageerror]',e.message));
  page.on('requestfailed',r=>console.log('[reqfail]',r.url().slice(0,90),r.failure()&&r.failure().errorText));
  page.on('response',r=>{ if(r.status()>=400) console.log('[http]',r.status(),r.url().slice(0,100)); });
  page.on('console',m=>{ if(m.type()==='error'&&!m.text().includes('ERR_')) console.log('[page]',m.text().slice(0,200)); });
  console.log('loading page…');
  await page.goto(URL_,{waitUntil:'load',timeout:180000});
  try{ await page.waitForFunction('window.__ready===true',{timeout:60000}); }
  catch(e){ console.log('BOOT ERROR:',await page.evaluate(()=>window.__err||'(no __err)')); throw e; }
  console.log('map ready');
  await settle(page,12000);

  if(mode==='frame'){
    const t=+(process.argv[3]||0);
    await page.evaluate(t=>window.__setT(t),t);
    await settle(page);
    const out=process.argv[4]||`build/frame_${t}.png`;
    fs.mkdirSync(path.dirname(out),{recursive:true});
    await page.screenshot({path:out});
    const info=await page.evaluate(()=>({cam:window.__cam,rail:window.__railDebug,tiles:Object.keys(window.__map.style.tileManagers||{}).length}));
    console.log('saved',out,JSON.stringify(info));
  }
  if(mode==='warm'){
    const t0=+(process.argv[3]||0), t1=+(process.argv[4]||240), step=+(process.argv[5]||0.5);
    console.log('warming tiles…');
    for(let t=t0;t<=t1;t+=step){ await page.evaluate(t=>window.__setT(t),t); await settle(page,2600); const pct=Math.round((t-t0)/(t1-t0)*100); if(pct%10===0&&pct>0) console.log(' warm '+pct+'%'); }
    console.log('warm done');
  }
  if(mode==='frames'){
    const fps=+(process.argv[3]||24), t0=+(process.argv[4]||0), t1=+(process.argv[5]||await page.evaluate(()=>window.__duration));
    const dir=process.argv[6]||'build/frames';
    fs.mkdirSync(dir,{recursive:true});
    const n=Math.round((t1-t0)*fps);
    const base=Math.round(t0*fps);
    console.log(`rendering ${n} frames @${fps}fps -> ${dir}`);
    const tStart=Date.now();
    const cdp=await page.createCDPSession();
    let captured=0;
    for(let i=0;i<n;i++){
      const t=t0+i/fps;
      const jp=path.join(dir,`f${String(base+i).padStart(5,'0')}.jpg`);
      if(fs.existsSync(jp)&&fs.statSync(jp).size>2000){ continue; }   // 断点续渲
      await page.evaluate(t=>window.__setT(t),t);
      await settle(page,captured===0?12500:2400);
      const {data}=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:93,fromSurface:true,optimizeForSpeed:true});
      fs.writeFileSync(jp+'.tmp',Buffer.from(data,'base64'));
      fs.renameSync(jp+'.tmp',jp);
      captured++;
      if(i%40===0){
        const el=(Date.now()-tStart)/1000;
        console.log(`frame ${i}/${n}  t=${t.toFixed(1)}s  ${(el/(i+1)*1000).toFixed(0)}ms/f  eta ${((n-i)*(el/(i+1))).toFixed(0)}s`);
      }
    }
    console.log('frames done in',((Date.now()-tStart)/1000).toFixed(0),'s');
  }
  } finally { await browser.close(); }
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
