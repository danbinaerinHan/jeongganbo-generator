(() => {
'use strict';
// 모음곡 안의 순서는 공개된 정간보의 piece 번호(1부터)와 같다.
// duration은 영상 길이, playSeconds는 첫 각부터 마지막 각까지의 연주 길이이다.
const recital='국립국악원 정악단 정기공연';
const suite=['상령산','중령산','세령산','가락덜이','상현도드리','염불도드리','타령','군악'];
// 국립국악원 공연별 출연진과 영상에 따른 편성이다. 정간보에 실린 파트와 다를 수 있다.
// 천년만세는 국악아카이브 A023451, 수제천은 국립국악원 자료 A008126 참조.
const chamber=['피리','대금','단소','해금','가야금','거문고','양금','장구'];
const winds=['피리','대금','소금','해금','아쟁','장구','좌고','박'];
const pyeong={instruments:['피리','대금','소금','해금','가야금','거문고','아쟁','장구','좌고','박'],
 title:'평조회상',event:recital,startAtScore:true,movements:suite,
 note:'중령산·염불도드리·타령 악보에는 일부 꾸밈음이 생략되었습니다.',
  noteEn:'Some ornaments are omitted from the scores of Jungnyeongsan, Yeombul Dodeuri, and Taryeong.'};
window.JGB_CONCERTS=[
 {id:'YYGyC1qnr78',title:'천년만세',date:'2016. 4. 9.',duration:566.55,playSeconds:556,
  instruments:chamber,
  movements:['계면가락도드리','양청도드리','우조가락도드리'],
  note:'계면가락도드리 악보에는 일부 꾸밈음이 생략되었습니다. 양청도드리 60각과 우조가락도드리 19각은 각각 6정간입니다.',
  noteEn:'Some ornaments are omitted from Gyemyeon Garak Dodeuri. Gak 60 in Yangcheong Dodeuri and gak 19 in Ujo Garak Dodeuri each contain six cells.'},
 {id:'ENJZ7n-1xXA',title:'현악영산회상',date:'2016. 5. 21.',duration:660.34,playSeconds:643,
  instruments:chamber,
  movements:['하현도드리','염불도드리','타령']},
 {id:'0HeRuk1vk0c',title:'현악영산회상',date:'2016. 4. 16.',duration:650.60,playSeconds:638,
  instruments:chamber,
  movements:['염불도드리','타령','군악']},
 {id:'zLKfdurEx4M',title:'현악영산회상 타령',event:'국립국악원 토요정담',date:'2015. 3. 14.',duration:235.6,playSeconds:225,
  instruments:['대금','가야금'],
  note:'대금과 가야금으로 연주한 타령입니다.',
  noteEn:'Taryeong is played on the daegeum and gayageum.'},
 // 현악취타의 장구는 영상 중앙에서 확인된다.
 {id:'6N-77sFUud4',title:'현악취타',date:'2016. 6. 4.',duration:415,playSeconds:408,
  instruments:['해금','가야금','거문고','장구'],
  movements:['취타','길군악'],note:'길군악 악보는 11각까지 제공합니다.',
  noteEn:'The score for Gilgunak covers the first 11 gak.'},
 {id:'TVgonc_yATI',title:'현악도드리',date:'2016. 4. 16.',duration:408.6,playSeconds:396,
  instruments:['생황','단소','가야금','거문고','양금','장구'],
  aliases:['웃도드리','밑도드리'],note:'가야금·양금은 웃도드리 악보를, 거문고는 밑도드리 악보를 사용합니다.',
  noteEn:'The gayageum and yanggeum use the Utdodeuri score. The geomungo uses Mitdodeuri.'},
 {id:'WPulqJMLf4E',title:'수제천',date:'2015. 11. 21.',duration:725,playSeconds:705,chapters:true,
  instruments:winds,
  movements:['1장','3장','4장'],note:'연주 순서는 1장, 3장, 4장입니다. 각 번호는 장마다 1각부터 시작합니다.',
  noteEn:'The performers play sections 1, 3, and 4. Gak numbering restarts in each section.'},
 {id:'LOohE5z3zN0',title:'동동·수제천',event:recital,date:'2016. 3. 26.',duration:1539.04,playSeconds:1467,startAtScore:true,
  instruments:winds,
  movements:['동동','수제천'],note:'동동에 이어 수제천 전 4장을 연주합니다.',
  noteEn:'Dongdong is followed by all four sections of Sujecheon.'},
 {id:'Zp-PAXT3S5Y',title:'관악영산회상 상령산',event:'국립부산국악원 토요신명',date:'2016. 3. 26.',duration:609.195,playSeconds:567,
  instruments:winds,
  note:'마지막 각은 16정간에서 끝납니다.',
  noteEn:'The last gak ends on cell 16.'},
 // 같은 영상 앞부분의 단회상은 삼현육각 연주 장면, 뒷부분의 평조회상은 공연 대표 이미지를 쓴다.
 {id:'Da_GbWOnw8E',title:'관악영산회상',label:'관악영산회상 단회상',event:recital,date:'2024. 3. 29.',duration:4844.04,playSeconds:1347,startAtScore:true,
  instruments:['피리 2대','대금','해금','장구','좌고'],aliases:['삼현육각'],thumbnail:'mq1',
  movements:suite,note:'각 번호는 연주 순서를 따릅니다. 중령산·염불도드리·군악의 반복 구절은 원보와 순서가 다를 수 있습니다.',
  noteEn:'Gak numbers follow the performance. Repeated phrases in Jungnyeongsan, Yeombul Dodeuri, and Gunak may differ in order from the source score.'},
 {...pyeong,id:'Da_GbWOnw8E-pyeong',video:'Da_GbWOnw8E',date:'2024. 3. 29.',duration:4844.04,playSeconds:3036},
 {...pyeong,id:'_opLG86rrtM',date:'2018. 9. 21.',duration:5013.36,playSeconds:2583}
].map(p=>({event:'국립국악원 토요명품공연',...p}));
})();
