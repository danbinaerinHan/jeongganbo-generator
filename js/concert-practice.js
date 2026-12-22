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
 const partLabel=ko=>playAlong&&ko==='양금'?tr('양금 · 연습용','Yanggeum · Practice'):tr(ko+' 악보',nameOf(ko));
 for(const col of pieces[0].cols)instrument.add(new Option(partLabel(col.name),col.name));
 if(playAlong&&measures.every(m=>m.parts.at(-1).extra))instrument.add(new Option(partLabel('양금'),'양금'));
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
 let width=2,lines=2,activeNotes,bands,rolling=false,move,progress=0;
 const followKey='jgb_practice_follow_v1';
 try{
   if(localStorage.getItem(followKey)==='on'){chosen=true;size=1}
   if(localStorage.getItem(followKey+'_solo')==='on')$('grouping').value='1';
 }catch{}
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
 // Use the same playhead position as the listening view. The measure number
 // and part names stay above the sounding row while the paper moves.
 function measureFollow(cap,head){
   if(!move)move=frame.contentWindow.jgbPracticeFollower(board);
   board.style.setProperty('--cap-height',cap+'px');
   const box=board.getBoundingClientRect(),notes=activeNotes.getBoundingClientRect();
   const rows=activeNotes.childElementCount,cell=notes.height/rows;
   const gap=rolling?head-3+parseFloat(getComputedStyle(board).rowGap):0;
   const standard=+pieces[which].doc.controls.beats||rows;
   move(progress,{cell,rows,standard,gap,y:board.scrollTop+notes.top-box.top,height:box.height,inset:head});
 }
 function fitRoll(){
   const current=buttons[1],css=getComputedStyle(board);
   const cap=current.querySelector('.cap').offsetHeight;
   const head=cap+current.querySelector('.names').offsetHeight+3;
   const width=board.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
   const cols=Math.max(...buttons.slice(0,3).filter(el=>!el.hidden).map(el=>+el.dataset.cols));
   const standard=+pieces[which].doc.controls.beats||activeNotes.childElementCount;
   const size=Math.max(58,board.clientHeight/(2*standard));
   const side=Math.max(1,Math.floor(4*Math.min(104,size,width/cols,(board.clientHeight-head-6)/3.4))/4);
   const strip=strips[0];
   strip.style.setProperty('--side',side+'px');
   strip.classList.remove('tight','short-names');
   board.classList.add('magnified');
   $('zoomSetting').hidden=true;
   measureFollow(cap,head);
 }
 // Size both rows together. A short gak must not magnify its glyphs.
 function fit(){
   if(!enabled||!activeNotes||!board.contains(activeNotes))return;
   if(rolling){fitRoll();return}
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
   for(const strip of visible){
     strip.style.setProperty('--side',side+'px');
     strip.style.setProperty('--gap',gap+'px');
     strip.style.setProperty('--inset',Math.max(0,Math.floor((h-n*side-head)/2))+'px');
     strip.classList.toggle('tight',side<31);
     strip.classList.toggle('short-names',!solo&&side<22);
   }
   if(enlarge)measureFollow(cap,head);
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
   cap.append(make('small','movement',nameOf(pieces[m.i].name)),make('b','',lang.en&&instrument.value?String(m.g+1):gakLabel(m.g+1)),make('span','status'));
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
     col.lang='ko';col.title=tr(p.name,nameOf(p.name)+' · '+p.name);col.dataset.short=p.name[0];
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
   el.setAttribute('aria-label',tr(pieces[m.i].name+' '+(m.g+1)+'각으로 이동',
     'Jump to '+nameOf(pieces[m.i].name)+', gak '+(m.g+1)));
   el.onclick=()=>{
     jump(cueTime(pieces[m.i],m.g));
     range();
   };
 }
 function layout(here){
   const half=width/2;
   let slots;
   if(rolling){
     slots=[here-1,here,here+1];
   }else if(lines===1&&width===2){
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
     el.querySelector('.status').textContent=k===here?tr('현재','Now'):k===here+1?tr('다음','Next'):'';
     if(k===here)activeNotes=el.querySelector('.notes');
   });
   const next=measures[slots.find(k=>k>here&&measures[k]?.i!==which)];
   const link=$('yangRecording'),title=pieces[which].doc.controls.title;
   const take=instrument.value==='양금'&&window.JGB_LISTEN_API.local&&yg.recordingAt(title,gak,program.id);
   link.hidden=!take;
   if(take){
     link.href=lang.url('listen-audio.html?solo=양금&gak='+(take.gak+1)+'#'+take.num);
     link.title=tr('별도 녹음 · ','Separate recording · ')+nameOf(title)+' '+gakLabel(take.gak+1);
   }else link.removeAttribute('href');
   $('tip').textContent=extraSelected()?tr('양금 연습용 악보 · 공연 편성표에는 양금이 명시되어 있지 않습니다.',
     'Yanggeum practice part · The concert program does not list yanggeum.'):
     next?tr(program.chapters?'다음 장　':'다음 곡　','Next · ')+nameOf(pieces[next.i].name):
     instrument.value?nameOf(instrument.value)+tr(' 파트보　·　합주 음원 재생',' part · Ensemble audio'):
     rolling?tr('각을 선택하면 해당 위치로 이동합니다.','Select a gak to jump to it.'):
     lines===1&&width===2?tr('홀수 각은 오른쪽에, 짝수 각은 왼쪽에 표시합니다.','Odd-numbered gak appear on the right, even on the left.'):
       tr('정간보는 오른쪽부터 읽습니다. 각을 선택하면 해당 위치로 이동합니다.','Read from right to left. Select a gak to jump to it.');
   fit();
 }
 function redraw(){
   previous=-1;
   const solo=!!instrument.value;
   if(enabled&&!chosen&&!solo)size=preferredSize();
   for(const b of document.querySelectorAll('[data-count]'))pressed(b,+b.dataset.count===size);
   const group=solo?$('grouping').value:(size===4?'2x2':String(size));
   rolling=group==='1';
   board.classList.toggle('rolling',rolling);
   width=rolling?3:parseInt(group,10);lines=group.includes('x')?2:1;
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
     select.replaceChildren(...Array.from({length:n},(_,g)=>new Option(gakLabel(g+1),g)));
   }
   $('from').value=gak;
   $('to').value=Math.min(n-1,gak+3);
   lastPiece=which;
   updateLabel();
 }
 function updateLabel(){
   const button=$('startPractice');
   if(session?.counting&&session.left){
     const count=session.left;
     $('count').textContent=tr('예비박 ','Count-in ')+count;
     button.textContent=tr('예비박 '+count+'　·　취소','Cancel ('+count+')');
   }else if(session)button.textContent=tr('연습 정지','Stop');
   else{
     const a=+$('from').value+1,b=+$('to').value+1;
     const span=a===b?String(a):a+'–'+b;
     button.textContent=tr(span+'각 연습','Play '+span);
   }
 }
 let currentNotice=['',''];
 function notice(ko='',en=''){
   currentNotice=[ko,en];
   $('notice').textContent=tr(ko,en);
 }
 function localize(){
   for(const option of instrument.options)if(option.value)option.textContent=partLabel(option.value);
   for(const id of ['from','to']){
     for(const option of $(id).options)option.textContent=gakLabel(+option.value+1);
   }
   notice(...currentNotice);
   updateLabel();
   previous=-1;
   for(const el of buttons)delete el.dataset.index;
 }
 let lit=[];
 function display(spot,voices){
   if(!enabled)return;
   if(extraSelected())voices=null;
   if(lastPiece!==which)range();
   if(!connected||!frame.contentWindow.jgbPracticeCell)return;
   const here=starts[which]+gak;
   progress=spot?spot.cell+spot.frac:cursor>=pieces[which].cells.at(-1)?measures[here].n:0;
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
     activeRow?.classList.remove('current');
     row?.classList.add('current');activeRow=row;
   }
   if(row)el.style.setProperty('--y',100*progress/measures[here].n+'%');
   if(board.classList.contains('magnified'))move(progress);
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
     notice();
   }else{
     expectedRate=player.getPlaybackRate();
     $('speed').value=expectedRate;
     notice('영상에서 지원하는 재생 속도를 적용했습니다.','Using a playback speed supported by this video.');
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
   updateLabel();
   const play=()=>{
     session.counting=false;session.requested=performance.now();$('count').textContent='';
     updateLabel();
     held=false;pending=t;watchBuffering();player.seekTo(t,true);player.playVideo();
   };
   if(!session.counting){play();return}
   player.pauseVideo();held=true;pending=null;show(t);
   // Four cues at the local pulse of the selected passage, scaled with the player.
   const interval=(cells[first+span]-t)*1000/expectedRate;
   let left=4;
   function cue(){
     if(!left){play();return}
     session.left=left--;
     updateLabel();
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
       notice('영상의 재생 위치를 확인하세요.','Check the playback position in the video.');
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
 $('grouping').onchange=()=>{
   try{localStorage.setItem(followKey+'_solo',$('grouping').value==='1'?'on':'off')}catch{}
   redraw();
 };
 $('largeNotes').onchange=fit;
 for(const b of document.querySelectorAll('[data-count]'))b.onclick=()=>{
   chosen=true;
   size=+b.dataset.count;
   try{localStorage.setItem(followKey,size===1?'on':'off')}catch{}
   redraw();
 };
 return {display,redraw,stop,intercept,switchMode,speed,updateLabel,localize,get enabled(){return enabled}};
}
