// 공연별로 필요한 판본과 정간별 시각만 묶는다. 악보 원본·변환물은 공개 리포 밖에서 관리한다.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { concertLanes, gayageumBook } from './listen-gayageum.mjs';

function dataFiles() {
  const box={};box.window=box;
  for(const file of ['js/concert-catalog','js/listen-sync','시안/천년만세-악보','시안/천년만세-정렬',
    '시안/합주-공연','시안/합주-모음곡','시안/상령산-정렬','시안/수제천-정렬','시안/연음-정렬',
    '시안/양금-악보','시안/양금-정렬']) {
    runInNewContext(readFileSync(new URL('../'+file+'.js',import.meta.url),'utf8'),box);
  }
  return box.window;
}

export function concertData(book = gayageumBook()) {
  const w=dataFiles(), suite=w.SUITE_DATA, catalog=w.CONCERT_DATA;
  const versions={'Zp-PAXT3S5Y':w.SANG_TIMING,WPulqJMLf4E:w.SUJE_TIMING,YYGyC1qnr78:w.CHEON_TIMING};
  const concerts=Object.create(null);
  for(const program of w.JGB_CONCERTS){
    const key=program.id, isSuite=!!suite.timing[key];
    const timing=versions[key]||suite.timing[key]||catalog.timing[key];
    assert.equal(timing.video,program.video||key);
    const scores=isSuite?suite.scores:catalog.scores;
    const docs=key==='YYGyC1qnr78'?w.CHEON_SCORES:key==='Zp-PAXT3S5Y'?[suite.sang]:timing.pieces.map(p=>scores[p.title]);
    assert.equal(docs.length,timing.pieces.length);
    const yanggeum={};
    const voices=w.YEONEUM_DATA[key]||w.YANGGEUM_CUES.concerts[key]||null;
    for(const [index,doc] of docs.entries()){
      const piece=timing.pieces[index];
      assert.equal(piece.title,doc.controls.title);
      assert.deepEqual(Array.from(piece.rows,r=>r.length),Array.from(w.JGB_LISTEN_SYNC.gakBeatsOf(doc)));
      if(program.title==='평조회상'||w.YANGGEUM_CUES.concerts[key]){
        const name=piece.title==='현악도드리'?'웃도드리':piece.title.replace(/^영산회상 /,'현악영산회상 ');
        if(w.YANGGEUM_SCORES[name])yanggeum[name]=w.YANGGEUM_SCORES[name];
      }
    }
    concerts[key]={
      key,timing,docs:docs.map(doc=>concertLanes(doc,key,book)),voices,yanggeum,isSuite,yeoneum:!!w.YEONEUM_DATA[key],
      source:'국립국악원 정악보 OMR 자료 · Kim, Han, Jeong & Valero-Mas (2025), Han et al. (2026) · 공연에 맞춰 우물사이 정간보로 변환 및 발췌 · https://creativecommons.org/licenses/by-nc-sa/4.0/'
    };
  }
  return concerts;
}
