'use strict';
const $=s=>document.getElementById(s), sync=window.JGB_LISTEN_SYNC, frame=$('score');
const programs=window.JGB_CONCERTS;
const {timing,docs:originalDocs,voices:partTimings,isSuite,yeoneum,yanggeum}=window.JGB_CONCERT;
window.YANGGEUM_SCORES=yanggeum;
const program=programs.find(p=>p.id===window.JGB_CONCERT.key);
const id=program.video||program.id;
const revised=id==='Zp-PAXT3S5Y'||id==='WPulqJMLf4E';
const key='umulsai.yt.anchors.'+program.id+(revised?'.dtw2':'.dtw1');
const fmt=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const precise=t=>{const cs=Math.round(t*100);return fmt(cs/100)+'.'+String(cs%100).padStart(2,'0')};
const send=m=>frame.contentWindow.postMessage(m,location.origin);
const colors={대금:'#2e5e8c',피리:'#4f7d3a',해금:'#b5532f',가야금:'#c08a1e',거문고:'#6e4a2e',아쟁:'#814978',양금:'#a8506e'};
const yg=window.JGB_YANGGEUM;
const performer=yg.players[program.id];
const docs=performer?originalDocs.map(d=>yg.addPart(d,d.controls.title,program.id)):originalDocs;
for(const doc of docs){
 // Without an explicit length the editor creates just enough gaks for one page.
 doc.gakUserSet=true;
 doc.controls.lyricsLane=true;
 doc.controls.gakPerRow??='3';
}
const pieces=docs.map(doc=>({
 doc, name:doc.controls.title.split(' ').at(-1), beats:sync.gakBeatsOf(doc),
 bowless:window.JGB_LISTEN_BOWS.withoutBows(doc),
 cols:doc.parts.map(p=>({name:p.instrument,color:colors[p.instrument],toggle:false}))
}));
// These are times measured on this exact video's audio, in performance order.
for(const entry of programs){
 $('program').add(new Option(entry.menu||entry.title,entry.id,false,entry===program));
}
$('program').onchange=()=>{
 const url=new URL(location.href);
 url.searchParams.set('v',$('program').value);
 url.searchParams.delete('piece');
 url.searchParams.delete('gak');
 url.hash=practice.enabled?'practice':'';
 location.assign(url);
};
$('chapters').style.setProperty('--count',Math.min(4,pieces.length));
if(program!==programs[0]){
 document.title=$('program').selectedOptions[0].text+' · 우물사이';
 document.querySelector('.heading h2').textContent=program.title;
 frame.title=program.title+' 정간보';
 const credit=(program.event||'국립국악원 토요명품공연')+'　'+program.date;
 document.querySelector('.credit span').textContent=credit;
 const source=document.querySelectorAll('.sources p');
 source[0].textContent=credit+' 영상과 소리는 국립국악원 YouTube에서 재생합니다.';
 if(yeoneum)source[1].textContent='양옆의 화살표는 합주 진행을, 색은 악기별 위치를 보여 줍니다. 쉬는 동안에는 색이 사라집니다. 연음에서 구별되는 선율은 따로 맞추고, 소리가 겹쳐 구별하기 어려운 곳은 공통 박자를 따릅니다. 한 악기만 펼치면 화살표도 그 악기를 따라갑니다.';
 source[2].textContent=program.note;
 const books=pieces[0].cols.filter(c=>['해금','아쟁'].includes(c.name)).map(c=>'『'+c.name+'정악보』');
 source[3].textContent='국립국악원 정악보를 우물사이 정간보로 변환했습니다.'+(books.length?' 활 방향은 '+books.join('와 ')+'를 참고했습니다.':'');
 if(pieces.length===1)document.querySelector('.row b').textContent='연주 시작';
 if(program.chapters)document.querySelector('.row b').textContent='장별 이동';
}
if(performer){
 document.querySelectorAll('.sources p')[1].append(' 양금은 율명과 타점이 함께 뚜렷한 곳에서만 위치를 따로 맞췄습니다.');
 document.querySelectorAll('.sources p')[3].append(' 양금은 '+performer+'의 연주이며, 악보는 국립국악원 『양금정악보』(2025)를 따랐습니다.');
}
if(timing.video!==id||timing.pieces.length!==pieces.length)throw Error('영상 정렬 자료 불일치');
const rows=timing.pieces.flatMap((entry,i)=>{
 const p=pieces[i];
 if(entry.title!==p.doc.controls.title||entry.rows.length!==p.beats.length||
    entry.rows.some((r,g)=>r.length!==p.beats[g])||
    (i>0&&timing.pieces[i-1].end!==entry.rows[0][0]))throw Error('악보 정렬 자료 불일치');
 return entry.rows;
});
const base=rows.map(r=>r[0]).concat(timing.pieces.at(-1).end);
if(rows.flat().concat(base.at(-1)).some((t,i,list)=>!Number.isFinite(t)||(i&&t<=list[i-1])))throw Error('정간 시각 오류');
let edits={};
try{edits=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
let player,ready=false,connected=false,drawn=false,mode='focus',version=0;
let which=-1,gak=0,cursor=0,pending=null,last='',held=false;
const starts=pieces.map((p,i)=>pieces.slice(0,i).reduce((n,v)=>n+v.beats.length,0));
const total=rows.length;
function calibrate(custom){
 // A manual edit moves only one boundary. Retain the measured rhythm within
 // the two neighbouring gaks and leave all other cell times untouched.
 if(!custom||typeof custom!=='object'||Array.isArray(custom))return false;
 const times=base.slice();
 for(const [key,t] of Object.entries(custom)){
   const k=Number(key);
   if(!Number.isInteger(k)||k<0||k>total||!Number.isFinite(t)||t<0||t>program.duration)return false;
   times[k]=t;
 }
 if(rows.some((r,k)=>times[k+1]-times[k]<.1*r.length))return false;
 pieces.forEach((p,i)=>{
   const start=starts[i];
   p.anchors=times.slice(start,start+p.beats.length+1).map((t,g)=>({t,end:g===p.beats.length}));
   p.cells=p.beats.flatMap((n,g)=>{
     const k=start+g, original=rows[k];
     if(times[k]===base[k]&&times[k+1]===base[k+1])return original;
     const scale=(times[k+1]-times[k])/(base[k+1]-base[k]);
     return original.map(t=>times[k]+(t-base[k])*scale);
   });
   p.cells.push(p.anchors.at(-1).t);
   p.tracks=window.yeoneumTracks(p,timing.pieces[i],partTimings?.[p.doc.controls.title]);
   p.offsets=sync.gakStarts(p.beats);
 });
 return true;
}
function soloTrack(p){
 return practice.enabled&&p.tracks?.find(v=>v.name===$('instrument').value);
}
function cueTime(p,g){
 const track=soloTrack(p);
 return track&&g<p.beats.length?track.cells[p.offsets[g]]:p.anchors[g].t;
}
function locate(p,t,a=p.cells){
 if(t<a[0]||t>=a.at(-1))return null;
 let lo=0,hi=a.length-1;
 while(hi-lo>1){
   const mid=(lo+hi)>>1;
   if(a[mid]<=t)lo=mid;else hi=mid;
 }
 const spot=sync.spotOfPos(lo,p.beats);
 // Only animate the cursor inside the currently sounding cell.
 spot.frac=(t-a[lo])/(a[hi]-a[lo]);
 return spot;
}
if(!calibrate(edits)){edits={};calibrate(edits)}
const bows=window.JGB_LISTEN_BOWS.bind($('lsBows'),()=>{
 if(practice.enabled)practice.redraw();
 else if(connected&&which>=0)send({type:'jgb-embed-lanes',lanes:bows.visible?null:pieces[which].bowless});
});
const practice=practicePanel();

// Keep both iframes mounted when the device rotates. Only the same set of
// settings and links moves between the wide layout and the compact dialog.
function setupTools(){
 const dock=matchMedia('(min-width:1000px) and (min-height:680px) and (orientation:landscape)');
 const dialog=$('toolsDialog'), controls=$('controls'), links=$('related');
 const nav=links.parentElement, content=$('toolsContent');
 function place(){
   document.body.classList.toggle('compact',!dock.matches);
   if(dock.matches){
     if(dialog.open)dialog.close();
     $('toolsSlot').append(controls);
     nav.prepend(links);
   }else{
     content.append(controls,links);
   }
 }
 $('showTools').onclick=()=>{
   dialog.showModal();
   content.scrollTop=0;
 };
 $('closeTools').onclick=()=>dialog.close();
 dialog.addEventListener('click',event=>{
   if(event.target!==dialog)return;
   const {left,right,top,bottom}=dialog.getBoundingClientRect();
   if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close();
 });
 controls.addEventListener('click',event=>{
   if(dialog.open&&event.target.closest('#retry,#startOver,#sections button'))dialog.close();
   if(dialog.open&&event.target.closest('#chapters button')&&$('sections').hidden)dialog.close();
 });
 dock.addEventListener('change',place);
 place();
}
setupTools();
$('workName').textContent=program.title;
function sendView(){
 send({type:'jgb-embed-view',mode,dark:document.body.classList.contains('dark')});
}
function draw(){
 if(!connected||which<0)return;
 if(practice.enabled){last='';return}
 drawn=false;
 sendView();
 send({type:'jgb-embed-doc',version:++version,doc:pieces[which].doc,lanes:bows.visible?null:pieces[which].bowless});
}
function warning(s){$('msg').textContent=s;$('msg').hidden=false}
function updateSourceLink(t){
 const link=$('openVideo');
 const at=Math.floor(t);
 if(link.dataset.at===String(at))return;
 link.dataset.at=at;
 link.href='https://www.youtube.com/watch?v='+id+(at>0?'&t='+at+'s':'');
 link.textContent=$('retry').hidden&&!program.startAtScore?'국립국악원 YouTube ↗':fmt(at)+'부터 YouTube에서 보기 ↗';
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
 const m=e.data||{};
 if(m.type==='jgb-embed-ready'){
   connected=true;draw();show(cursor);
 }else if(m.type==='jgb-embed-drawn'&&m.version===version){
   if(m.error)return warning('정간보를 그릴 수 없습니다.');
   drawn=true;last='';show(cursor);
 }
});
function describe(){
 const g=Number($('pick').value),mark=starts[which]+g;
 const t=pieces[which].anchors[g].t;
 $('info').textContent=(edits[mark]==null?'연주 분석　':'지정한 시각　')+precise(t);
 $('clear').disabled=edits[mark]==null;
}
function show(t){
 cursor=t;updateSourceLink(t);
 const index=Math.max(0,pieces.findLastIndex(p=>t>=p.cells[0]));
 const p=pieces[index];
 if(which!==index){
   which=index;sections();
   const book=$('yangBook');
   book.hidden=!(performer||program.title==='평조회상');
   if(!book.hidden){
     if(window.JGB_LISTEN_API.local){
       book.href='시안/양금-시험/index.html?score='+encodeURIComponent(p.doc.controls.title);
       book.target='_blank';
     }else{
       book.href='concert.html?v='+program.id+'&piece='+(index+1)+'&instrument=양금#practice';
       book.onclick=event=>{
         if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
         event.preventDefault();
         if($('toolsDialog').open)$('toolsDialog').close();
         practice.switchMode(true);
         $('instrument').value='양금';
         $('instrument').dispatchEvent(new Event('change'));
       };
     }
   }
   $('title').textContent=pieces.length===1?'':program.chapters?p.name:'제'+(index+1)+'곡 '+p.name;
   $('pieceName').textContent=$('title').textContent||program.date;
   $('pick').replaceChildren(...p.anchors.map((a,g)=>new Option(a.end?(program.chapters?'장 끝':'곡 끝'):(g+1)+'각',g)));
   describe();
   [...$('chapters').children].forEach((b,i)=>{b.classList.toggle('active',i===index);b.setAttribute('aria-pressed',String(i===index))});
   draw();
 }
 const solo=soloTrack(p);
 const spot=locate(p,t,solo?.cells);
 const voices=spot&&p.tracks?.map(v=>({
   ...locate(p,t,v.cells),rest:v.rests.some(([a,b])=>t>=a&&t<b)
 }));
 gak=spot?.gak??(t<p.anchors[0].t?0:p.beats.length-1);
 const state=[index,mode,gak,spot?.cell,spot?.frac.toFixed(3),Math.floor(t),held,pending!=null].join('/');
 if(last===state)return;
 last=state;
 bows.available(!!p.bowless&&!(practice.enabled&&$('instrument').value));
 for(const b of $('sections').children){
   const active=gak>=+b.dataset.start&&gak<=+b.dataset.end;
   if(b.getAttribute('aria-pressed')!==String(active))b.setAttribute('aria-pressed',String(active));
 }
 $('pos').textContent=spot?(gak+1)+'각 '+(spot.cell+1)+'정간':t<p.anchors[0].t?'연주 시작 전':'연주 끝';
 $('clock').textContent=(held?'악보 탐색 · ':pending!=null?'이동 중 · ':'')+fmt(t);
 $('number').textContent=(gak+1)+' / '+p.beats.length+'각';
 const status=$('voiceState');
 status.hidden=!p.tracks;
 if(p.tracks){
   const resting=voices?p.cols.filter((col,i)=>voices[i].rest&&(!solo||col.name===solo.name)):[];
   const label=resting.length===p.cols.length?'선율 쉼':resting.length?
     resting.map(c=>c.name).join('·')+' 쉼':solo?solo.name+' 진행':'악기별 진행';
   if(status.textContent!==label){
     status.textContent=label;
     status.title=label;
     status.dataset.brief=label.length>7?resting.length+'개 악기 쉼':label;
   }
 }
 const original=p.doc.sourceGaks?.[gak];
 $('number').title=original?'원보 '+original+'각':'';
 $('back').disabled=which===0&&gak===0;
 $('next').disabled=which===pieces.length-1&&gak===p.beats.length-1;
 if(practice.enabled){practice.display(spot,voices);return}
 if(!drawn)return;
 send({type:'jgb-embed-head',soft:true,gak,voices,prevGak:gak-1,nextGak:gak+1===p.beats.length?-1:gak+1,
   idle:!spot,cell:spot?.cell,frac:spot?.frac,cols:p.cols,follow:true});
}
function jump(t){
 practice.stop();
 held=true;pending=null;
 if(ready){
   const state=player.getPlayerState();
   if(state===1||state===2||state===3||state===0){
     pending=t;held=false;
     player.seekTo(t,true);
   }else player.cueVideoById({videoId:id,startSeconds:t});
 }
 show(t);
}
function selectRange(i,start,end){
 const url=new URL(location.href);
 url.searchParams.set('piece',i+1);
 url.searchParams.set('gak',start+1);
 url.hash=practice.enabled?'practice':'';
 history.replaceState(null,'',url);
 jump(cueTime(pieces[i],start));
 if(practice.enabled){
   $('from').value=start;
   $('to').value=end;
   practice.updateLabel();
 }
}
function sections(){
 const p=pieces[which], data=timing.pieces[which];
 const starts=program.id==='Zp-PAXT3S5Y'?[0,4,8,11]:data.title==='현악도드리'?[0,4,10,24,28,38,56]:data.sections||
   (isSuite&&p.beats.length>16?Array.from({length:Math.ceil(p.beats.length/12)},(_,j)=>12*j):[]);
 const byChapter=/상령산$|평조회상 중령산$|^수제천$|^현악도드리$/.test(data.title);
 const bar=$('sections');
 bar.hidden=starts.length<2;
 bar.replaceChildren(...starts.map((start,j)=>{
   const end=(starts[j+1]??p.beats.length)-1;
   const b=document.createElement('button');
   b.dataset.start=start;b.dataset.end=end;
   const range=(start+1)+'–'+(end+1)+'각';
   b.textContent=byChapter?(j+1)+'장':range;
   b.title=range+' · '+precise(p.anchors[start].t);
   b.onclick=()=>selectRange(which,start,end);
   return b;
 }));
}
function chapters(){
 $('chapters').replaceChildren(...pieces.map((p,i)=>{
   const b=document.createElement('button'), tm=document.createElement('time');
   tm.textContent=precise(p.anchors[0].t);b.append(p.name,tm);
   b.classList.toggle('active',i===which);b.setAttribute('aria-pressed',String(i===which));
   b.onclick=()=>selectRange(i,0,p.beats.length-1);return b;
 }));
}
function skip(d){
 let i=which,g=gak+d;
 if(g<0)g=pieces[--i].beats.length-1;
 else if(g>=pieces[i].beats.length){i++;g=0}
 jump(cueTime(pieces[i],g));
}
$('back').onclick=()=>skip(-1);$('next').onclick=()=>skip(1);
$('pick').onchange=describe;
$('pick').closest('details').ontoggle=e=>{if(e.target.open){$('pick').value=gak;describe()}};
function save(change){
 const next={...edits}, n=starts[which]+Number($('pick').value);
 if(change==null)delete next[n];else next[n]=change;
 if(!calibrate(next)){$('info').textContent='앞뒤에 지정한 시각과 순서를 확인해 주세요.';return}
 edits=next;chapters();sections();last='';show(cursor);describe();
 try{localStorage.setItem(key,JSON.stringify(edits))}catch{}
}
$('mark').onclick=()=>{if(ready&&!held&&pending==null)save(player.getCurrentTime())};
$('clear').onclick=()=>save(null);
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
 mode=b.dataset.mode;
 for(const x of document.querySelectorAll('[data-mode]')){
   x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b));
 }
 sendView();last='';show(cursor);
};
const query=new URL(location.href).searchParams;
const initialPiece=pieces[Number(query.get('piece'))-1];
const initialGak=Number(query.get('gak')||1)-1;
const initialTime=initialPiece?.anchors[initialGak];
chapters();show(initialTime&&!initialTime.end?initialTime.t:program.startAtScore?pieces[0].cells[0]:0);
if(location.hash==='#practice'){
 const instrument=$('instrument');
 if([...instrument.options].some(o=>o.value===query.get('instrument')))instrument.value=query.get('instrument');
 practice.switchMode(true);
 const section=[...$('sections').children].find(b=>+b.dataset.start===initialGak);
 if(initialPiece&&section)$('to').value=section.dataset.end;
 practice.updateLabel();
}
frame.src='editor.html?embed=1&practice=1&v=stage1';
function tick(){
 if(!ready||held)return;
 const state=player.getPlayerState();
 if(state!==1&&state!==2&&state!==0)return;
 const t=player.getCurrentTime();
 if(practice.intercept(t,state))return;
 if(!Number.isFinite(t)||pending!=null&&Math.abs(t-pending)>2)return;
 pending=null;
 const end=pieces.at(-1).cells.at(-1);
 if(program.startAtScore&&state===1&&cursor<end&&t>=end){
   player.pauseVideo();show(end);return;
 }
 $('mark').disabled=false;show(t);
}
let bufferingTimer;
function watchBuffering(){
 clearTimeout(bufferingTimer);
 bufferingTimer=setTimeout(()=>{
   if(!ready||![-1,3].includes(player.getPlayerState()))return;
   $('retry').hidden=$('startOver').hidden=false;
   delete $('openVideo').dataset.at;
   updateSourceLink(pending??cursor);
   warning('영상 연결이 지연되고 있습니다. 기다리거나 위 링크에서 선택한 위치를 여세요.');
 },8000);
}
function videoError(code){
 clearTimeout(bufferingTimer);
 const at=pending??cursor;
 practice.stop();$('startPractice').disabled=true;
 ready=false;held=true;pending=null;$('mark').disabled=true;$('retry').hidden=$('startOver').hidden=false;
 delete $('openVideo').dataset.at;
 warning('영상 재생이 멈췄습니다. 다시 연결하거나 위 링크에서 선택한 위치를 여세요. (YouTube '+code+')');
 show(at);
}
function onYouTubeIframeAPIReady(){
 player=new YT.Player('yt',{width:'100%',height:'100%',videoId:id,host:'https://www.youtube-nocookie.com',
   playerVars:{origin:location.origin,playsinline:1,start:Math.floor(cursor)},
   events:{
     onReady(){ready=true;$('startPractice').disabled=false;if(practice.enabled)practice.speed()},
     onStateChange(e){
       if(e.data===3)watchBuffering();
       if(e.data===1){
         clearTimeout(bufferingTimer);
         if(ready&&!$('retry').hidden){
           $('msg').hidden=$('retry').hidden=$('startOver').hidden=true;
           delete $('openVideo').dataset.at;
         }
         held=false;pending=null;
       }
       $('mark').disabled=held||![1,2].includes(e.data);
       tick();
     },
     onError(e){videoError(e.data)}
   }
 });
}
$('retry').onclick=()=>{
 if(!window.YT?.Player){location.reload();return}
 clearTimeout(bufferingTimer);
 practice.stop();ready=false;held=true;pending=null;
 $('startPractice').disabled=$('mark').disabled=true;
 player?.destroy();$('msg').hidden=$('retry').hidden=$('startOver').hidden=true;
 delete $('openVideo').dataset.at;
 updateSourceLink(cursor);onYouTubeIframeAPIReady();
};
$('startOver').onclick=()=>{show(0);$('retry').click()};
setInterval(tick,50);
document.body.classList.remove('initializing');
$('concertLoad').hidden=true;
const youtubeAPI=document.createElement('script');
youtubeAPI.src='https://www.youtube.com/iframe_api';
youtubeAPI.onerror=()=>videoError('연결 실패');
document.head.append(youtubeAPI);
