// Optional browser check. Run tools/listen-local.mjs separately, then
// node tools/check-listen-layout.cjs http://localhost:4187/ [chrome|webkit]
// Requires Playwright or playwright-core and the selected browser.
const assert = require('node:assert/strict');
const {chromium, webkit} = (() => {
  try { return require('playwright') } catch { return require('playwright-core') }
})();
const base = new URL(process.argv[2] || 'http://localhost:4187/');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname));
const engine = process.argv[3] || 'chrome';
const phone = [390,844], wide = [844,390], pad = [834,1194], padWide = [1194,834];
const sizes = [phone,wide,pad,padWide,[1032,1376],[1376,1032],[1024,1366],[1366,1024],
  [375,667],[667,375],[320,568],[568,320],[640,900],[768,1024],[1024,768],[1366,768]];

async function check(p) {
  const errors = [];
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(e.message));
  // Isolate the score UI from the remote player. The separate audio page uses local tracks.
  await p.route('https://www.youtube.com/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:''}));
  // 썸네일과 외부 플레이어의 로딩을 분리한다. 첫 공연은 이미지가 차단된 경우도 확인한다.
  await p.route('https://i.ytimg.com/vi/**',r=>r.request().url().includes('/YYGyC1qnr78/')
    ? r.abort() : r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>'}));
  const open = path=>p.goto(new URL(path,base).href,{waitUntil:'domcontentloaded'});
  const focusLanes = (frame,parts)=>p.waitForFunction(([selector,expected])=>{
    const doc=document.querySelector(selector).contentDocument;
    const lanes=[...doc.querySelectorAll('.ef-cur .ef-lane')];
    return lanes.map(e=>e.dataset.part).join(',')===expected &&
      lanes.every(e=>!e.textContent.includes('{'));
  },[frame,parts.join(',')]);
  const practiceLanes = ()=>p.locator('.measure.active .beat:first-child .lane')
    .evaluateAll(els=>els.map(e=>e.dataset.instrument));
  async function resize([width,height]) {
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
  }
  async function titlePainting(selector) {
    await p.locator(selector).evaluate(strip=>{
      if(strip.querySelectorAll('image').length!==1) throw Error('Expected a single painting');
      const art=strip.querySelector('svg').getBoundingClientRect();
      const bar=document.querySelector('#topBar').getBoundingClientRect();
      const title=strip.nextElementSibling.querySelector('.brand-title').getBoundingClientRect();
      if(!art.height && strip.clientHeight<20) return;
      if(!art.width || art.top<bar.bottom-1 || art.bottom>title.top || Math.abs(art.left+art.right-innerWidth)>2 || art.left<0 || art.right>innerWidth)
        throw Error('Painting is missing or outside the title area: '+strip.className);
    });
  }
  async function geometry(...selectors) {
    const issues = await p.evaluate(selectors=>{
      const rect = el=>el.getBoundingClientRect();
      const problems = [];
      const outside = (el,box={left:0,top:0,right:innerWidth,bottom:innerHeight})=>{
        const r = rect(el);
        return !r.width || !r.height || r.left<box.left-1 || r.top<box.top-1 || r.right>box.right+1 || r.bottom>box.bottom+1;
      };
      const html=document.documentElement;
      if(html.scrollWidth>innerWidth+1 || html.scrollHeight>innerHeight+1)problems.push('document scroll');
      for(const s of selectors){
        const elements=[...document.querySelectorAll(s)];
        if(!elements.length||elements.some(el=>outside(el)))problems.push(s);
      }
      for(const s of ['#topBar','.bar','.quick','.ls-head','.ls-transport','.ls-mixbar']){
        const el=document.querySelector(s);
        if(el?.clientWidth&&el.scrollWidth>el.clientWidth+1)problems.push(s+' overflow');
      }
      const score=document.querySelector('#board');
      if(score?.clientHeight){
        const bounds=rect(score);
        for(const cell of score.querySelectorAll('.measure:not([hidden]) .beat:first-child [data-part]')){
          const {width,height}=rect(cell);
          if(Math.abs(width-height)>.1||outside(cell,bounds))problems.push('cell size');
        }
        for(const el of score.querySelectorAll('.measure:not([hidden]) .notes')){
          if(outside(el,bounds))problems.push('notes clipped');
        }
      }
      const frame=document.querySelector('#lsScore,#score');
      const svg=frame?.contentDocument.querySelector('body.embed-focus .ef-cur svg');
      if(svg&&getComputedStyle(frame).visibility==='visible'){
        const r=rect(svg),v=svg.viewBox.baseVal;
        if(outside(svg,{left:0,top:0,right:frame.clientWidth,bottom:frame.clientHeight})||
          Math.abs(r.width/r.height-v.width/v.height)>.01)problems.push('focus ratio or clipping');
      }
      return [...new Set(problems)];
    },selectors);
    assert.deepEqual(issues,[],JSON.stringify({engine,viewport:p.viewportSize(),selectors,issues}));
  }

  await resize(phone);
  // Check that a tap on the newly visible score list tab works while scripts are still arriving.
  const stubList = r=>r.fulfill({json:{items:[],total:0},headers:{'access-control-allow-origin':'*'}});
  await p.route('**/rest/v1/rpc/list_scores',stubList);
  await p.route('**/js/browse.js*',async r=>{
    await new Promise(done=>setTimeout(done,350));
    await r.continue();
  },{times:1});
  await p.goto(new URL('browse.html',base).href,{waitUntil:'commit'});
  await p.tap('.sc-tab[data-tab=ngc]');
  assert.ok(await p.isVisible('#scLeadNgc'));
  await p.unroute('**/rest/v1/rpc/list_scores',stubList);
  await open('index.html');
  const menu = async selector=>p.locator(selector).evaluateAll(items=>items.map(a=>a.getAttribute('href')));
  assert.deepEqual(await menu('.hm-main>.hm-doors .hm-door'),['#edit','listen.html','browse.html']);
  for(const size of sizes){
    await resize(size);
    await geometry('.hm-main>.hm-doors .hm-door','.hm-main>.hm-doors .hm-door .brand-title svg');
    if(await p.isVisible('#hmBoard')) await geometry('#hmBoard .brand-title svg');
  }
  await resize(phone);
  await p.tap('#hmWrite');
  await p.waitForSelector('#hmEditTitle');
  assert.ok(!await p.isVisible('#hmListen'));
  assert.ok(await p.isVisible('.hm-edit-credit') && !await p.isVisible('.hm-home-credit'));
  assert.equal(await p.getAttribute('.editor-scene image','href'),'assets/brand/joseon/five-peaks.webp');
  assert.match(await p.getAttribute('.hm-edit-credit','href'),/gogung\.go\.kr\/.*psgudSn=363311/);
  assert.ok(await p.isVisible('.hm-art-credit a[href="https://www.kogl.or.kr/info/licenseType1.do"]'));
  const homeMark = async () => p.locator('.choose .brand-home').evaluate(a=>{
    const logo=a.querySelector('img'), word=a.querySelector('.brand-word svg');
    const {x,y,width,height}=a.getBoundingClientRect();
    if(!logo.naturalWidth || !logo.offsetWidth || !word.getBoundingClientRect().width || x>innerWidth*.1 || y>24)
      throw Error('Expected visible top-left home logo');
    return [x,y,width,height];
  });
  const editMarks = [];
  assert.deepEqual(await menu('.hm-edit .choice'),['editor.html','percussion.html']);
  for(const size of sizes){
    await resize(size);
    editMarks.push(await homeMark());
    await titlePainting('.editor-strip');
    await geometry('.hm-edit .choice','.hm-edit .brand-title svg','.hm-edit .hm-stamp > svg','.hm-edit .action','.hm-edit .brand-home');
  }
  await resize(phone);
  await p.tap('.hm-edit .brand-home');
  await p.waitForSelector('#hmWrite');
  assert.ok(await p.isVisible('.hm-home-credit') && !await p.isVisible('.hm-edit-credit'));
  await p.tap('#hmListen');
  await p.waitForSelector('.choice');
  assert.deepEqual(await menu('.choice'),['concert.html','listen-audio.html?mix=stems']);
  for (const [i,size] of sizes.entries()) {
    await resize(size);
    assert.deepEqual(await homeMark(),editMarks[i]);
    await geometry('.brand-home','.choice.concert','.choice.stems','.choice .action','.choose main .brand-title svg');
    await titlePainting('.ensemble-strip');
    await p.locator('.choice .preview img').evaluateAll(async previews=>{
      await Promise.all(previews.map(img=>img.decode()));
      for (const img of previews) {
        const art = img.getBoundingClientRect();
        const name = img.closest('.choice').querySelector('h2 svg').getBoundingClientRect();
        if (art.bottom > name.top && art.left < name.right) throw Error('Preview overlaps title');
      }
    });
  }
  await resize(phone);
  await p.tap('.listen .brand-home');
  await p.waitForSelector('#hmWrite');
  await p.tap('#hmListen');
  await p.tap('.choice.stems');
  await p.waitForSelector('#lsArt svg');
  assert.ok(await p.isChecked('input[name=lsSrc][value=stems]'));
  await p.tap('#lsBrowse');
  await p.tap('.ls-links a[href="listen.html"]');
  // Browsing and searching should not load an arbitrary performance first.
  const fetched=[];
  const trackConcerts = req=>{
    if(req.url().includes('/concert/v1/') || req.url().includes('youtube.com/iframe_api'))fetched.push(req.url());
  };
  p.on('request',trackConcerts);
  await p.tap('.choice.concert');
  await p.waitForSelector('#programHome .program-work');
  for(const size of sizes){
    await resize(size);
    await geometry('#programSearch','#programTitle','#programList li:first-child .program-work');
    assert.ok(await p.evaluate(()=>document.querySelector('.program-results').scrollWidth <= document.querySelector('.program-results').clientWidth+1));
  }
  await resize(phone);
  assert.deepEqual(await p.locator('[data-program="WPulqJMLf4E"] .program-piece').allTextContents(),['1장','3장','4장']);
  await p.waitForSelector('[data-program="YYGyC1qnr78"] .program-thumbnail img',{state:'detached'});
  assert.ok(await p.isVisible('[data-program="YYGyC1qnr78"] .program-thumbnail .program-time'));
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.program-row')].every(row=>
    row.querySelector('.program-instruments').children.length && row.querySelector('.program-thumbnail'))));
  const sharedVideo = await p.getAttribute('[data-program="Da_GbWOnw8E-pyeong"] img','src');
  assert.equal(sharedVideo,'https://i.ytimg.com/vi/Da_GbWOnw8E/mqdefault.jpg');
  assert.notEqual(await p.getAttribute('[data-program="Da_GbWOnw8E"] img','src'),sharedVideo);
  await p.fill('#programSearch','생황');
  assert.equal(await p.locator('.program-row:visible').count(),1);
  assert.equal(await p.locator('.program-row:visible .program-instruments .is-match').textContent(),'생황');
  await p.press('#programSearch','Enter');
  assert.ok(await p.locator('[data-program="TVgonc_yATI"] .program-work:focus').count());
  await p.fill('#programSearch','양금 타령 2016');
  assert.equal(await p.locator('.program-row:visible').count(),2);
  await p.press('#programSearch','Enter');
  assert.equal(await p.locator('.program-piece:focus').textContent(),'타령');
  await p.fill('#programSearch','없는악곡');
  await p.tap('#clearProgramSearch');
  await p.fill('#programSearch','평조회상 2024 군악');
  assert.equal(await p.locator('.program-row:visible').count(),1);
  assert.equal(await p.locator('.program-row:visible .program-piece.is-match').textContent(),'군악');
  const link=new URL(await p.locator('.program-row:visible .program-piece.is-match').getAttribute('href'),base);
  assert.equal(link.searchParams.get('v'),'Da_GbWOnw8E-pyeong');
  assert.equal(link.searchParams.get('piece'),'8');
  await p.fill('#programSearch','양청도드리');
  p.off('request',trackConcerts);
  assert.deepEqual(fetched,[]);
  await p.tap('.program-row:visible .program-piece.is-match');
  await p.waitForFunction(()=>typeof drawn!=='undefined' && drawn);
  assert.equal(await p.evaluate(()=>which),1);
  assert.equal(await p.textContent('#lsBows'),'곁줄');
  await focusLanes('#score',[]);
  await p.tap('#lsBows');
  await focusLanes('#score',[2,3]);
  await p.tap('#program');
  assert.equal(await p.textContent('#programDialog [aria-current]'),'양청도드리');
  await p.keyboard.press('Escape');
  assert.ok(!await p.isVisible('#programDialog'));
  assert.equal(await p.evaluate(()=>which),1);
  // Change movement after the iframe starts loading but before its ready event.
  await p.evaluate(()=>{
    window.YT={Player:class {
      constructor(_,opts){this.events=opts.events;this.start=opts.playerVars.start}
      cueVideoById(options){this.start=options.startSeconds}
      getPlayerState(){return 5}
      destroy(){}
    }};
    onYouTubeIframeAPIReady();
  });
  await p.tap('#program');
  await p.tap('.program-row.is-current .program-piece:last-child');
  assert.ok(!await p.isVisible('#programDialog'));
  assert.equal(await p.evaluate(()=>which),2);
  assert.equal(new URL(p.url()).searchParams.get('piece'),'3');
  assert.ok(await p.evaluate(()=>{
    player.events.onReady();
    return player.start===pieces[2].cells[0];
  }));
  // The direct link and a fresh connection must follow the selected movement after an error.
  await p.evaluate(()=>player.events.onError({data:5}));
  const external=new URL(await p.getAttribute('#openVideo','href'));
  assert.equal(external.searchParams.get('v'),'YYGyC1qnr78');
  assert.equal(external.searchParams.get('t'),await p.evaluate(()=>Math.floor(pieces[2].cells[0])+'s'));
  await p.tap('#program');
  await p.tap('.program-row.is-current .program-piece:first-child');
  assert.ok(await p.evaluate(()=>which===0&&$('retry').hidden&&player.start===Math.floor(pieces[0].cells[0])));
  // A cached editor can finish before the audio script. Its ready message must still reach the parent.
  await p.route('**/js/listen.js*', async r=>{
    await new Promise(done=>setTimeout(done,500));
    await r.continue();
  },{times:1});
  await open('listen.html?gak=2#0005');
  await p.waitForURL('**/listen-audio.html?gak=2#0005');
  await p.waitForSelector('.ls-item.on[data-num="0005"]',{state:'attached'});
  assert.ok(await p.isChecked('input[name=lsSrc][value=master]'));
  await p.waitForFunction(()=>{
    const frame=document.querySelector('#lsScore');
    return getComputedStyle(frame).visibility==='visible' &&
      frame.contentDocument.querySelector('.ef-cur text.ef-name')?.textContent;
  });
  // 평조회상은 해금·아쟁·가야금이 모두 있고 공연 영상과 표시 설정을 공유한다.
  assert.equal(await p.getAttribute('#lsBows','aria-pressed'),'true');
  await focusLanes('#lsScore',[2,3,4]);
  await p.tap('[data-view="sheet"]');
  const sheetImages = ()=>p.evaluate(()=>document.querySelector('#lsScore').contentDocument.querySelectorAll('#sheet image').length);
  const marked=await sheetImages();
  await p.tap('#lsBows');
  await p.waitForFunction(n=>document.querySelector('#lsScore').contentDocument.querySelectorAll('#sheet image').length<n,marked);
  assert.ok(await sheetImages()>0);
  await p.tap('[data-view="focus"]');
  await focusLanes('#lsScore',[]);
  await open('listen-audio.html');
  await p.waitForSelector('#lsArt svg');
  await p.tap('#lsBrowse');
  await p.fill('#lsSearch','상령산');
  await p.tap('.ls-item[data-num="0005"]');
  await p.waitForFunction(()=>document.querySelector('#lsScore')?.contentDocument.querySelector('.ef-cur text.ef-name')?.textContent);
  await p.locator('#lsSeek').evaluate(e=>{e.value=+e.max*.57;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))});
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.querySelector('.ef-prev svg')?.clientWidth);
  for(const size of sizes){
    await resize(size);
    await geometry('#lsScore','#lsPlay','#lsExpand','#lsSeek','#lsLoop','#lsBows','#lsListToggle');
  }
  await resize(phone);
  await p.tap('#lsExpand');
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.body.classList.contains('embed-reading'));
  await geometry('#lsScore','#lsExpand','#lsPlay');
  await p.tap('#lsExpand');
  await p.tap('#lsShowPanel');
  await p.waitForSelector('#lsPanel #lsMaster input');
  await p.tap('#lsPanel #lsMaster .mute');
  await p.tap('#lsClosePanel');
  assert.equal(await p.getAttribute('#lsMute','aria-pressed'),'true');
  await p.tap('#lsMute');
  assert.equal(await p.getAttribute('#lsMute','aria-pressed'),'false');
  await p.tap('.ls-src label:has([value="stems"])');
  await p.tap('#lsShowPanel');
  const solo=p.locator('#lsPanel .solo').first();
  await solo.tap();
  assert.equal(await solo.getAttribute('aria-pressed'),'true');
  await resize(padWide);
  assert.equal(await solo.getAttribute('aria-pressed'),'true');
  assert.ok(!await p.isVisible('#lsScrim'));
  await resize(phone);
  await p.tap('[data-view=sheet]');
  await geometry('#lsScore','#lsPlay','#lsSeek');
  await p.tap('[data-view=focus]');
  await p.tap('#lsLoop');
  await p.tap('#lsCancel');
  await p.tap('#lsListToggle');
  await p.keyboard.press('Escape');
  assert.ok(!await p.isVisible('#lsScrim'));

  await open('concert.html?v=YYGyC1qnr78&piece=1&gak=3#practice');
  await p.waitForSelector('.measure.active .beat');
  assert.deepEqual(await practiceLanes(),[]);
  await p.tap('#lsBows');
  assert.deepEqual(await practiceLanes(),['해금','가야금']);
  const checkBoard = ()=>geometry('.film','#board','.measure.active .notes','#instrument','#next','#back','#startPractice');
  for(const size of sizes){
    await resize(size);
    await checkBoard();
    if([phone,wide,pad,padWide].includes(size)){
      const expected=[phone,wide].includes(size)?2:4;
      assert.equal(await p.locator('#board .measure:not([hidden])').count(),expected);
    }
  }
  await resize(phone);
  const incoming = () => p.locator('[data-index="3"]').evaluate(el=>el.getBoundingClientRect().x);
  const x=await incoming();
  await p.tap('#next');
  assert.equal(await incoming(),x,'the next measure must stay on the same side');
  await p.tap('#showTools');
  await p.selectOption('#from','2');await p.selectOption('#to','7');
  await p.selectOption('#speed','.75');await p.tap('label:has(#loop)');
  await p.tap('#closeTools');
  assert.match(await p.textContent('#startPractice'),/3–8각/);
  await p.tap('[data-count="4"]');
  await resize(wide);await checkBoard();
  assert.equal(await p.locator('#board .strip:visible').count(),2);
  await resize(padWide);
  await p.tap('#lsBows');
  assert.deepEqual(await practiceLanes(),[]);
  assert.deepEqual(await p.evaluate(()=>['from','to','speed'].map(id=>document.getElementById(id).value)),['2','7','.75']);
  assert.ok(await p.isChecked('#loop'));
  await p.selectOption('#instrument','가야금');
  assert.ok(!await p.isVisible('#lsBows'));
  assert.deepEqual(await practiceLanes(),['가야금']);
  await p.selectOption('#instrument','해금');
  assert.ok(!await p.isVisible('#lsBows'));
  await p.tap('#program');
  await p.fill('#programSearch','수제천 좌고 3장');
  const nextPiece=new URL(await p.locator('.program-row:visible .program-piece.is-match').getAttribute('href'),base);
  assert.equal(nextPiece.searchParams.get('instrument'),'해금');
  assert.equal(nextPiece.hash,'#practice');
  assert.equal(nextPiece.searchParams.get('piece'),'2');
  await p.tap('#closeProgram');
  assert.equal(await p.inputValue('#instrument'),'해금');
  for(const group of ['2','4','8','4x2','2x2']){
    await p.selectOption('#grouping',group);
    for(const size of [pad,phone,wide]){
      await resize(size);await checkBoard();
      assert.ok(await p.locator('.measure.active .lane[data-instrument="해금"]').count());
    }
  }
  await p.tap('#listenMode');await p.waitForFunction(()=>drawn);
  for(const size of [phone,wide,pad,padWide]){
    await resize(size);await geometry('.film','#score','#next','#back');
  }
  await open('concert.html?v=Zp-PAXT3S5Y&piece=1&gak=3#practice');
  await p.waitForSelector('.measure.active .beat');
  await p.tap('#lsBows');
  assert.deepEqual(await practiceLanes(),['해금','아쟁']);
  await p.tap('#lsBows');
  await p.selectOption('#instrument','아쟁');
  assert.deepEqual(await practiceLanes(),['아쟁']);
  await p.selectOption('#instrument','');
  assert.deepEqual(await practiceLanes(),[]);
  for(const size of [phone,wide,pad,[1032,1376],[1376,1032]]){
    await resize(size);await checkBoard();
    assert.equal(await p.locator('.measure:not([hidden])').count(),2);
  }
  await resize([390,704]);
  const beat=p.locator('.active.measure .current');
  const initialHeight=(await beat.boundingBox()).height;
  await p.tap('#showTools');
  await p.tap('label:has(#largeNotes)');
  await p.tap('#closeTools');
  assert.ok((await beat.boundingBox()).height>initialHeight);
  for(const [g,c] of [[1,0],[1,10],[1,19],[2,0]]){
    await p.evaluate(([g,c])=>show(pieces[0].cells[pieces[0].offsets[g]+c]+.005),[g,c]);
    const row=await beat.boundingBox(), names=await p.locator('.measure.active .names').boundingBox();
    const board=await p.locator('#board').boundingBox();
    assert.ok(row.y>=names.y+names.height-1 && row.y+row.height<=board.y+board.height+1,'current beat visible under sticky names');
  }
  // 현악도드리에는 해금·아쟁이 없어도 가야금 곁줄을 켤 수 있다.
  await open('concert.html?v=TVgonc_yATI&piece=1&gak=4');
  await p.waitForFunction(()=>typeof drawn!=='undefined' && drawn);
  await p.tap('#lsBows');
  await focusLanes('#score',[0]);
  assert.ok(await p.frameLocator('#score').locator('.ef-cur .ef-lane image').count());

  // Vertical follow is opt-in. Check the rendered paper, not the scroll
  // offset alone, since the three mounted gaks are recycled at a boundary.
  await p.emulateMedia({reducedMotion:'no-preference'});
  await resize(phone);
  const pyeong='concert.html?v=Da_GbWOnw8E-pyeong&piece=1&gak=2';
  await open(pyeong);
  await p.waitForFunction(()=>typeof drawn!=='undefined' && drawn);
  const roll=async()=>{
    const state=await p.evaluate(()=>{
      const frame=document.querySelector('#score,#lsScore');
      const doc=frame.contentDocument, box=s=>doc.querySelector(s).getBoundingClientRect();
      const svg=doc.querySelector('.ef-cur svg'),v=svg.viewBox.baseVal,r=svg.getBoundingClientRect();
      const stage=box('.ef-stage'),header=box('.ef-heading');
      const head=svg.lastElementChild.querySelector('path');
      const pointer=head?.getBoundingClientRect();
      const next=box('.ef-next svg');
      return {cell:r.width*11/v.width,distortion:Math.abs(r.height/v.height-r.width/v.width),
        y:r.top,head:header.top,position:pointer?.y+pointer?.height/2,
        next:next.top,top:stage.top,bottom:stage.bottom,
        inside:r.left>=-1&&r.right<=frame.clientWidth+1,
        fixed:header.bottom<=stage.top+1&&header.height>0};
    });
    assert.ok(state.distortion<.01&&state.inside&&state.fixed,JSON.stringify(state));
    return state;
  };
  const advance=async(g,c,f=0)=>{
    await p.evaluate(([g,c,f])=>{
      const a=pieces[0],i=a.offsets[g]+c;
      show(a.cells[i]+f*(a.cells[i+1]-a.cells[i]));
    },[g,c,f]);
    // The parent posts the playhead to the score iframe asynchronously.
    await p.waitForFunction(([g,c,f])=>{
      const pane=document.querySelector('#score').contentDocument.querySelector('.ef-cur');
      const pointer=pane.querySelector('svg>g:last-child path');
      return +pane.dataset.gak===g+1 && pointer &&
        Math.abs(pointer.transform.baseVal.getItem(0).matrix.f/11-c-f)<.001;
    },[g,c,f]);
    const r=await roll();
    assert.ok(r.position-f*r.cell>=r.top-1 && r.position+(1-f)*r.cell<=r.bottom+1,
      'current row visible '+JSON.stringify({g,c,f,r}));
    return r;
  };
  const natural=await p.frameLocator('#score').locator('.ef-cur svg').evaluate(el=>
    el.getBoundingClientRect().width*11/el.viewBox.baseVal.width);
  const before=await p.evaluate(()=>cursor);
  await p.tap('[data-mode=follow]');
  await p.waitForFunction(()=>document.querySelector('#score').contentDocument.querySelector('.ef-heading span')?.textContent);
  assert.equal(await p.evaluate(()=>cursor),before);
  const first=await advance(1,0);
  assert.ok(first.cell>natural*1.5);
  const middle=await advance(1,9,.25),later=await advance(1,9,.75);
  assert.ok(middle.y<first.y&&first.head===later.head);
  assert.ok(Math.abs(middle.y-later.y-middle.cell*.5)<1.1,'fractional scroll');
  const end=await advance(1,19,.999),start=await advance(2,0);
  assert.ok(end.next<end.bottom&&Math.abs(end.next-start.y)<2,'no jump at gak boundary');
  await focusLanes('#score',[2,3,4]);
  await p.tap('#lsBows');
  await focusLanes('#score',[]);
  assert.ok((await roll()).cell>start.cell);
  await p.tap('#lsBows');
  await focusLanes('#score',[2,3,4]);
  for(const size of [[320,568],wide,pad,phone]){
    await resize(size);
    await advance(2,12,.5);
    await advance(2,19,.999);
    await advance(1,0);
  }
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>typeof drawn!=='undefined' && drawn &&
    document.querySelector('#score').contentWindow.matchMedia('(prefers-reduced-motion:reduce)').matches);
  assert.equal(await p.getAttribute('[data-mode=follow]','aria-pressed'),'true');
  const still=await advance(1,9,.1);
  assert.equal((await advance(1,9,.9)).y,still.y);
  await advance(1,19,.9);
  await p.tap('[data-mode=focus]');
  await p.waitForFunction(()=>!document.querySelector('#score').contentDocument.body.classList.contains('embed-follow'));
  await geometry('#score','[data-mode=follow]');

  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.waitForFunction(()=>!document.querySelector('#score').contentWindow.matchMedia('(prefers-reduced-motion:reduce)').matches);
  await p.tap('#practiceMode');
  await p.tap('[data-count="1"]');
  for(const size of [phone,[320,568],wide,phone]){
    await resize(size);
    for(const [g,c,f] of [[1,0,0],[1,10,.5],[1,19,.999],[2,0,0]]){
      await p.evaluate(([g,c,f])=>{
        const a=pieces[0],i=a.offsets[g]+c;
        show(a.cells[i]+f*(a.cells[i+1]-a.cells[i]));
      },[g,c,f]);
      const r=await beat.boundingBox(),box=await p.locator('#board').boundingBox();
      const names=await p.locator('.measure.active .names').boundingBox();
      assert.ok(r.height>=30&&r.y>=names.y+names.height-1&&r.y+r.height<=box.y+box.height+1,'practice follows');
    }
  }
  await p.selectOption('#instrument','가야금');
  await p.selectOption('#grouping','1');
  assert.deepEqual(await practiceLanes(),['가야금']);
  assert.ok((await beat.boundingBox()).height>=40);
  await p.selectOption('#grouping','2');
  await p.selectOption('#instrument','');
  await p.tap('[data-count="2"]');
  await checkBoard();

  // The first gak has 15 notes, the jangdan template has 20. Never scroll
  // the final five empty rows past the current note.
  await resize([320,568]);
  await open('concert.html?v=Zp-PAXT3S5Y&piece=1&gak=1');
  await p.waitForFunction(()=>typeof drawn!=='undefined' && drawn);
  await p.tap('[data-mode=follow]');
  await p.waitForFunction(()=>document.querySelector('#score').contentDocument.body.classList.contains('embed-follow'));
  const shortEnd=await advance(0,14,.999),longStart=await advance(1,0);
  assert.ok(Math.abs(shortEnd.next-longStart.y)<2);
  await p.tap('[data-mode=focus]');
  await resize(phone);

  await open('listen-audio.html?mix=stems#0005');
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.querySelector('.ef-cur text.ef-name')?.textContent);
  await p.tap('[data-view=follow]');
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.querySelector('.ef-heading button')?.textContent);
  const fixedStart=await roll();
  await p.locator('#lsSeek').evaluate(e=>{e.value=+e.max*.57;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))});
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.querySelector('.ef-cur svg').getBoundingClientRect().top<0);
  const fixedMiddle=await roll();
  assert.ok(fixedMiddle.y<fixedStart.y&&fixedMiddle.head===fixedStart.head&&fixedMiddle.cell>=34);
  const part=p.frameLocator('#lsScore').locator('.ef-heading button').first();
  await part.tap();
  await p.waitForFunction(()=>document.querySelector('#lsScore').contentDocument.querySelector('.ef-heading button.dim'));
  await part.tap();
  await p.tap('#lsExpand');
  await resize(wide);await roll();
  await resize(phone);await roll();
  await p.tap('#lsExpand');
  await p.tap('[data-view=focus]');
  await p.waitForFunction(()=>!document.querySelector('#lsScore').contentDocument.body.classList.contains('embed-follow'));
  await geometry('#lsScore','#lsPlay','#lsSeek');
  assert.deepEqual(errors,[]);
  console.log(engine+' ✓ '+sizes.length+' viewports, navigation, legacy bookmarks, focus, follow, sheet, controls, rotation, loop settings, practice and solo scores');
}

(async()=>{
  const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio']});
  try {
    const page=await browser.newPage({hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    await check(page);
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
