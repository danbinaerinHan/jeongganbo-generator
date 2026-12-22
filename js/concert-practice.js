'use strict';
// In a two-line layout only the completed line is replaced.
function practicePanel(){
 const board=$('board'), instrument=$('instrument');
 // These two Pyeongjo recitals have a full-length score but no credited
 // Yanggeum part. Only offer the separate book as a play-along exercise.
 const playAlong=program.title==='평조회상'&&!performer;
 const measures=pieces.flatMap((p,i)=>{
   const doc=playAlong?yg.addPart(p.doc,p.doc.controls.title):p.doc;
   const cols=doc.parts.map((part,k)=>p.cols[k]||{name:part.instrument,color:colors[part.instrument],extra:true});
   const lines=doc.parts.map(part=>part.melody.split('\n'));
   function rows(text){
     return /[^|\s]/.test(text||'')?text.split('\n').map(line=>line.split('|').map(x=>x.trim())):null;
   }
   const lanes=doc.parts.map(part=>rows(part.lyrics));
   const plainLanes=doc.parts.map((_,k)=>p.plainLanes?.[k]==null?lanes[k]:rows(p.plainLanes[k]));
   return p.beats.map((n,g)=>({i,g,n,parts:cols.map((col,k)=>({
     ...col,pi:k,lane:lanes[k]?.[g],plainLanes:plainLanes[k]?.[g],cells:lines[k][g].split('|').map(x=>x.trim())
   }))}));
 });
 for(const col of pieces[0].cols)instrument.add(new Option(col.name+' 악보',col.name));
 if(playAlong&&measures.every(m=>m.parts.at(-1).extra))instrument.add(new Option('양금 · 연습용','양금'));
 const extraSelected=()=>playAlong&&instrument.value==='양금';
 const strips=Array.from({length:2},()=>{
   const strip=make('div','strip');
   board.append(strip);
   return strip;
 });
 const buttons=Array.from({length:8},()=>{
   const el=document.createElement('button');
   el.className='measure';

   return el;
 });
 let enabled=false,size=2,chosen=false,previous=-1,activeRow=null,lastPiece=-1;
 let width=2,lines=2,activeNotes,bands;
 // Prefer a two-row view only if there is enough room to read both lines.
 // Once the musician picks a layout, keep it even across rotation.
 function preferredSize(){
   const beats=pieces[0].beats[0];
   return beats<=12&&board.clientWidth>=540&&board.clientHeight>=2*(beats*20+46)+22?4:2;
 }
 const resize=new ResizeObserver(()=>{
   if(!enabled)return;
   if(!chosen&&!instrument.value&&size!==preferredSize())redraw();
   else fit();
 });
 resize.observe(board);
 const reduceMotion=matchMedia('(prefers-reduced-motion:reduce)');
 // In the optional large print view both measures move as a unit. Leave room
 // above the current note for the sticky measure number and instrument names.
 function follow(row,instant=false){
   if(!board.classList.contains('magnified')||!row||!board.contains(row))return;
   const box=board.getBoundingClientRect(),r=row.getBoundingClientRect();
   const relative=r.top-box.top, head=instrument.value?28:48;
   if(!instant&&relative>=head&&relative+r.height<=box.height-12)return;
   const top=board.scrollTop+relative-Math.max(head,(box.height+head)*.39);
   if(instant||reduceMotion.matches||relative<head)board.scrollTop=top;
   else board.scrollTo({top,behavior:'smooth'});
 }
 // Size both rows together. A short gak must not magnify its glyphs.
 function fit(){
   if(!enabled)return;
   const solo=!!instrument.value;
   const visible=strips.filter(el=>!el.hidden&&el.clientWidth);
   const displayed=visible.flatMap(strip=>[...strip.children]).filter(el=>!el.hidden&&el.dataset.index!=null);
   if(!displayed.length)return;
   const w=Math.min(...visible.map(el=>el.clientWidth));
   const css=getComputedStyle(board);
   const h=(board.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-parseFloat(css.rowGap)*(lines-1))/lines;
   const gap=solo?1:Math.min(46,Math.max(24,w*.055));
   const n=Math.max(...displayed.map(el=>measures[el.dataset.index].n));
   const cols=Math.max(...displayed.map(el=>Number(el.dataset.cols)));
   const cap=displayed[0].querySelector('.cap').offsetHeight;
   const head=cap+displayed[0].querySelector('.names').offsetHeight+3;
   const across=(w-gap*(width-1))/(cols*width), down=(h-head)/n;
   const canEnlarge=down<26&&across>down+1;
   const enlarge=$('largeNotes').checked&&canEnlarge;
   $('zoomSetting').hidden=!canEnlarge&&!$('largeNotes').checked;
   const side=Math.max(1,Math.floor(4*Math.min(across,enlarge?30:down))/4);
   board.classList.toggle('magnified',enlarge);
   board.style.setProperty('--row-size',(n*side+head)+'px');
   board.style.setProperty('--cap-height',cap+'px');
   for(const strip of visible){
     strip.style.setProperty('--side',side+'px');
     strip.style.setProperty('--gap',gap+'px');
     strip.style.setProperty('--inset',Math.max(0,Math.floor((h-n*side-head)/2))+'px');
     strip.classList.toggle('tight',side<31);
     strip.classList.toggle('short-names',!solo&&side<22);
   }
   if(enlarge)follow(activeRow,true);
   else board.scrollTop=0;
 }
 let session=null,timer=0,expectedRate=1;
 const pressed=(el,on)=>{el.classList.toggle('on',on);el.setAttribute('aria-pressed',String(on))};
 function make(tag,cls,text){
   const n=document.createElement(tag);n.className=cls;
   if(text!=null)n.textContent=text;
   return n;
 }
 function render(el,k){
   const m=measures[k], selected=instrument.value
     ?m.parts.filter(p=>p.name===instrument.value)
     :m.parts.filter(p=>!p.extra).map(p=>laneControl.visible?p:{...p,lane:p.plainLanes});
   const cap=make('span','cap');
   cap.append(make('small','movement',pieces[m.i].name),make('b','',m.g+1+'각'),make('span','status'));
   const grid=make('span','grid'), paper=make('span','paper');
   const names=make('span','names'),notes=make('span','notes');
   const renderer=frame.contentWindow, ratio=renderer.jgbLaneRatio;
   const cols=selected.length+selected.filter(p=>p.lane).length*ratio;
   el.dataset.cols=cols;
   el.style.setProperty('--cols',cols);
   paper.style.setProperty('--parts',cols);
   paper.style.setProperty('--rail',ratio);
   const major=new Set();
   let end=0;
   for(const n of renderer.jgbPracticeGroups(m.n,pieces[m.i].doc.controls))major.add(end+=n);
   for(const p of selected){
     if(p.lane)names.append(make('i','lane'));
     const col=make('span','',p.name);
     col.title=p.name;col.dataset.short=p.name[0];
     col.style.setProperty('--color',p.color);names.append(col);
   }
   for(let j=0;j<m.n;j++){
     const row=make('span','beat'+(major.has(j)?' major':''));
     for(const p of selected){
       const cell=make('span',''),txt=p.cells[j];
       if(p.lane){
         const rail=make('i','lane');
         rail.dataset.instrument=p.name;
         if(p.lane[j])rail.append(renderer.jgbPracticeLane(p.lane[j],txt));
         row.append(rail);
       }
       cell.dataset.part=p.pi;
       cell.style.setProperty('--color',p.color);
       // Preserve the editor's scale for single, subdivided and ornamented notes alike.
       if(txt)cell.append(renderer.jgbPracticeCell(txt));
       row.append(cell);
     }
     notes.append(row);
   }
   paper.append(names,notes);grid.append(paper);el.replaceChildren(cap,grid);
   el.dataset.index=k;
   el.setAttribute('aria-label',pieces[m.i].name+' '+(m.g+1)+'각으로 이동');
   el.onclick=()=>{
     jump(cueTime(pieces[m.i],m.g));
     range();
   };
 }
 function layout(here){
   const half=width/2;
   let slots;
   if(lines===1&&width===2){
     // Slot 0 is on the right. Keep the incoming measure in its existing slot.
     const adjacent=here+1<total?here+1:here-1;
     slots=here%2===0?[here,adjacent]:[adjacent,here];
   }else if(lines===1){
     // Bring in a new half-line before the player reaches the end.
     const from=Math.min(total-width, here-gak%half);
     slots=Array.from({length:width},(_,j)=>from+j);
   }else{
     // Start each movement on a fresh row, so the last 12-beat cells of
     // Gyemyeon never shrink the 4-beat opening of Yangcheong.
     const at=bands.findIndex(row=>row.includes(here));
     const other=bands[at+1]||bands[at-1];
     slots=at%2===0?bands[at].concat(other):other.concat(bands[at]);
   }
   buttons.forEach((el,i)=>{
     const k=slots[i],m=measures[k];
     el.hidden=!m;
     if(!m){el.classList.remove("active");el.removeAttribute("aria-current");return}
     if(el.dataset.index!==String(k))render(el,k);
     el.classList.toggle('active',k===here);
     el.classList.toggle('past',k<here);
     el.classList.toggle('newPiece',m.i!==which&&m.g===0);
     el.setAttribute('aria-current',k===here?'step':'false');
     el.querySelector('.movement').hidden=m.i===which;
     el.querySelector('.status').textContent=k===here?'현재':k===here+1?'다음':'';
     if(k===here)activeNotes=el.querySelector('.notes');
   });
   const next=measures[slots.find(k=>k>here&&measures[k]?.i!==which)];
   const link=$('yangRecording'),title=pieces[which].doc.controls.title;
   const take=instrument.value==='양금'&&window.JGB_LISTEN_API.local&&yg.recordingAt(title,gak,program.id);
   link.hidden=!take;
   if(take){
     link.href='listen-audio.html?solo=양금&gak='+(take.gak+1)+'#'+take.num;
     link.title='별도 녹음 · '+title+' '+(take.gak+1)+'각';
   }else link.removeAttribute('href');
   $('tip').textContent=extraSelected()?'양금 연습용 악보 · 공연 편성표에는 양금이 명시되어 있지 않습니다.':
     next?(program.chapters?'다음 장　':'다음 곡　')+pieces[next.i].name:
     instrument.value?instrument.value+' 파트보　·　합주 음원 재생':
     lines===1&&width===2?'홀수 각은 오른쪽에, 짝수 각은 왼쪽에 표시합니다.':'정간보는 오른쪽부터 읽습니다. 각을 선택하면 해당 위치로 이동합니다.';
   fit();
 }
 function redraw(){
   previous=-1;
   const solo=!!instrument.value;
   if(enabled&&!chosen&&!solo)size=preferredSize();
   for(const b of document.querySelectorAll('[data-count]'))pressed(b,+b.dataset.count===size);
   const group=solo?$('grouping').value:(size===2?'2':'2x2');
   width=parseInt(group,10);lines=group.includes('x')?2:1;
   bands=pieces.flatMap((p,i)=>Array.from({length:Math.ceil(p.beats.length/width)},(_,r)=>
     Array.from({length:width},(_,j)=>r*width+j<p.beats.length?starts[i]+r*width+j:null)));
   $('ensembleLayout').hidden=solo;
   $('grouping').hidden=!solo;
   strips.forEach((strip,r)=>{
     strip.hidden=r>=lines;
     strip.replaceChildren(...buttons.slice(r*width,(r+1)*width));
   });
   buttons.forEach(el=>delete el.dataset.index);
   board.classList.toggle('wide',lines===1);
   board.classList.toggle('single',solo);
   last='';show(cursor);
 }
 function range(){
   const n=pieces[which].beats.length;
   for(const select of [$('from'),$('to')]){
     select.replaceChildren(...Array.from({length:n},(_,g)=>new Option((g+1)+'각',g)));
   }
   $('from').value=gak;
   $('to').value=Math.min(n-1,gak+3);
   lastPiece=which;
   updateLabel();
 }
 function updateLabel(){
   if(session)return;
   const a=+$('from').value+1,b=+$('to').value+1;
   $('startPractice').textContent=(a===b?a:a+'–'+b)+'각 연습';
 }
 let lit=[];
 function display(spot,voices){
   if(!enabled)return;
   if(extraSelected())voices=null;
   if(lastPiece!==which)range();
   if(!connected||!frame.contentWindow.jgbPracticeCell)return;
   const here=starts[which]+gak;
   if(previous!==here){layout(here);previous=here}
   const el=activeNotes;
   const row=spot?el.children[spot.cell]:null;
   board.classList.toggle('byVoice',!!voices);
   const nextLit=[];
   if(voices){
     for(const [pi,voice] of voices.entries()){
       if(voice.rest)continue;
       const target=voice.gak===gak?el:buttons.find(b=>!b.hidden&&+b.dataset.index===starts[which]+voice.gak)?.querySelector('.notes');
       const cell=target?.children[voice.cell]?.querySelector('[data-part="'+pi+'"]');
       if(cell)nextLit.push(cell);
     }
   }
   for(const cell of lit)if(!nextLit.includes(cell))cell.classList.remove('sounding');
   for(const cell of nextLit)if(!lit.includes(cell))cell.classList.add('sounding');
   lit=nextLit;
   if(activeRow!==row){
     const newMeasure=activeRow?.parentNode!==row?.parentNode;
     activeRow?.classList.remove('current');
     row?.classList.add('current');activeRow=row;
     follow(row,newMeasure);
   }
   if(row)el.style.setProperty('--y',100*(spot.cell+spot.frac)/measures[here].n+'%');
 }
 function stop(pause=false){
   clearTimeout(timer);
   if(session&&pause&&ready)player.pauseVideo();
   session=null;$('count').textContent='';
   $('startPractice').classList.remove('playing');
   updateLabel();
 }
 function speed(){
   if(!ready||!player.setPlaybackRate)return;
   const rate=enabled?Number($('speed').value):1;
   if(player.getAvailablePlaybackRates().includes(rate)){
     expectedRate=rate;player.setPlaybackRate(rate);
     $('notice').textContent='';
   }else{
     expectedRate=player.getPlaybackRate();
     $('speed').value=expectedRate;
     $('notice').textContent='영상에서 지원하는 재생 속도를 적용했습니다.';
   }
 }
 function updateAddress(){
   const url=new URL(location.href);
   if(enabled&&instrument.value)url.searchParams.set('instrument',instrument.value);
   else url.searchParams.delete('instrument');
   url.hash=enabled?'practice':'';
   history.replaceState(null,'',url);
 }
 function switchMode(on){
   if(on===enabled)return;
   stop();enabled=on;updateAddress();
   document.body.classList.toggle('practicing',on);
   pressed($('practiceMode'),on);pressed($('listenMode'),!on);
   speed();lastPiece=-1;redraw();
   if(!on)draw();
 }
 function start(){
   if(!ready)return;
   if(session){stop(true);return}
   const p=pieces[which],a=+$('from').value,b=+$('to').value;
   const t=cueTime(p,a),end=cueTime(p,b+1);
   const cells=soloTrack(p)?.cells||p.cells,first=p.offsets[a];
   const span=p.beats[a]===4||p.beats[a]===8||program.chapters?1:Math.min(3,p.beats[a]);
   speed();
   session={t,end,counting:$('lead').checked,seeking:true};
   $('startPractice').classList.add('playing');
   $('startPractice').textContent='연습 정지';
   const play=()=>{
     session.counting=false;session.requested=performance.now();$('count').textContent='';
     $('startPractice').textContent='연습 정지';
     held=false;pending=t;watchBuffering();player.seekTo(t,true);player.playVideo();
   };
   if(!session.counting){play();return}
   player.pauseVideo();held=true;pending=null;show(t);
   // Four cues at the local pulse of the selected passage, scaled with the player.
   const interval=(cells[first+span]-t)*1000/expectedRate;
   let left=4;
   function cue(){
     if(!left){play();return}
     $('count').textContent='예비박 '+left--;
     $('startPractice').textContent='예비박 '+(left+1)+'　·　취소';
     timer=setTimeout(cue,interval);
   }
   cue();
 }
 function intercept(t,state){
   if(!session)return false;
   if(session.counting)return true;
   if(session.seeking){
     if(state!==1||Math.abs(t-session.t)>.65){
       if(performance.now()-session.requested<3000)return true;
       stop();pending=null;
       $('notice').textContent='영상의 재생 위치를 확인하세요.';
       return false;
     }
     session.seeking=false;
   }
   if(t<session.t-.7||t>session.end+1){stop();return false}
   if(t>=session.end){
     if($('loop').checked){
       session.seeking=true;session.requested=performance.now();pending=session.t;
       player.seekTo(session.t,true);show(session.t);
     }else{
       const end=session.end;
       stop(true);held=true;show(end-.001);
     }
     return true;
   }
   return false;
 }
 for(const id of ['from','to'])$(id).onchange=()=>{
   stop();
   if(+$('from').value>+$('to').value)$(id==='from'?'to':'from').value=$(id).value;
   updateLabel();
 };
 $('speed').onchange=speed;
 $('yangRecording').onclick=()=>{
   // Back returns to the same measure in the concert, even after a loop.
   const url=new URL(location.href);
   url.searchParams.set('piece',which+1);
   url.searchParams.set('gak',gak+1);
   history.replaceState(null,'',url);
 };
 $('startPractice').onclick=start;
 $('practiceMode').onclick=()=>switchMode(true);
 $('listenMode').onclick=()=>switchMode(false);
 instrument.onchange=()=>{stop(true);updateAddress();redraw()};
 $('grouping').onchange=redraw;
 $('largeNotes').onchange=fit;
 for(const b of document.querySelectorAll('[data-count]'))b.onclick=()=>{
   chosen=true;
   size=+b.dataset.count;
   redraw();
 };
 return {display,redraw,stop,intercept,switchMode,speed,updateLabel,get enabled(){return enabled}};
}
