// 첫 방문과 재생 중의 곡 목록은 같은 검색창과 링크를 쓴다.
// 영상 ID가 같은 공연도 정간보와 시작 위치가 다르므로 목록의 id를 링크에 넣는다.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const picker = $('programPicker'), dialog = $('programDialog');
  const list = $('programList'), search = $('programSearch');
  let current = null;
  const text = value => value.normalize('NFC').replace(/[\s·.\-\/]/g,'');
  const make = (tag, name, value) => {
    const el = document.createElement(tag);
    el.className = name;
    if (value) el.textContent = value;
    return el;
  };

  function link(program, index = null) {
    const url = new URL('concert.html', location.href);
    url.searchParams.set('v',program.id);
    if (index !== null) url.searchParams.set('piece',index + 1);
    if (current?.practice) {
      if (current.instrument) url.searchParams.set('instrument',current.instrument);
      url.hash = 'practice';
    }
    const label = index === null ? '' : program.movements[index];
    const a = make('a',label ? 'program-piece' : 'program-work',label);
    a.href = url.href;
    const context = (program.label || program.title)+' '+program.date;
    a.setAttribute('aria-label',label ? label+' · '+context : context+' 처음부터');
    if (program.id === current?.id) {
      if (index === current.piece || !program.movements) a.setAttribute('aria-current','true');
      a.addEventListener('click',event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        dialog.close();
        current.select(index ?? 0);
      });
    }
    return a;
  }

  function row(program) {
    const item = make('li','program-row');
    item.dataset.program = program.id;
    const title = program.label || program.title, parts = program.movements || [];
    const start = link(program);
    const play = make('span','program-play');
    play.setAttribute('aria-hidden','true');
    const heading = make('span','program-heading');
    heading.append(make('strong','',title),make('small','',program.date+'　'+program.event.replace(/^국립국악원 /,'')));
    const seconds = program.playSeconds;
    const duration = make('span','program-time',Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
    duration.title = '연주 시간';
    start.append(play,heading);
    item.append(start);
    if (program.id === current?.id) item.classList.add('is-current');
    const partLinks = parts.map((_,i) => link(program,i));
    if (partLinks.length) {
      const group = make('div','program-pieces');
      group.append(...partLinks);
      item.append(group);
    }
    item.append(duration);
    const fields = [title,program.title,program.date,program.event,...(program.aliases || [])].map(text);
    const names = parts.map(name => ({short:text(name),full:text(program.title+name)}));
    return {item,fields,names,partLinks};
  }

  let rows;
  function filter() {
    const terms = search.value.normalize('NFC').split(/\s+/).map(text).filter(Boolean);
    let matches = 0;
    for (const {item,fields,names,partLinks} of rows) {
      const remaining = terms.filter(term => !fields.some(field => field.includes(term)));
      const match = names.map(name => remaining.every(term => name.full.includes(term)));
      item.hidden = !!remaining.length && !match.some(Boolean);
      if (!item.hidden) matches++;
      partLinks.forEach((a,i) => a.classList.toggle('is-match',
        match[i] && (remaining.length > 0 || terms.some(term => names[i].short.includes(term)))));
    }
    $('programEmpty').hidden = matches > 0;
    $('programCount').textContent = matches ? '목록 '+matches+'개' : '일치하는 곡이 없습니다.';
    list.parentElement.scrollTop = 0;
  }
  function render() {
    rows = window.JGB_CONCERTS.map(row);
    list.replaceChildren(...rows.map(r => r.item));
    filter();
  }
  search.addEventListener('input',filter);
  search.addEventListener('keydown',event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const first = list.querySelector('li:not([hidden])');
    if (first) (first.querySelector('.is-match') || first.querySelector('a')).focus();
    else $('clearProgramSearch').focus();
  });
  $('clearProgramSearch').onclick = () => {
    search.value = '';
    filter();
    search.focus();
  };
  $('closeProgram').onclick = () => dialog.close();
  dialog.addEventListener('close',() => {
    if (!dialog.open) $('program').focus({preventScroll:true});
  });
  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });

  window.JGB_CONCERT_LIST = {
    home() {
      $('concertLoad').hidden = true;
      $('programHome').hidden = false;
      document.querySelector('main').hidden = true;
      document.body.classList.add('browsing');
      document.body.classList.remove('initializing');
      // 목록 → 공연 → 뒤로 가기에서 검색 결과와 스크롤 위치를 복원한다.
      const previous = history.state?.programList;
      search.value = previous?.query || '';
      render();
      list.parentElement.scrollTop = previous?.top || 0;
      list.addEventListener('click',() => {
        const programList = {query:search.value,top:list.parentElement.scrollTop};
        history.replaceState({...history.state,programList},'');
      });
    },
    open(state) {
      current = state;
      $('programTitle').textContent = '곡 목록';
      $('closeProgram').hidden = false;
      search.value = '';
      dialog.append(picker);
      render();
      dialog.showModal();
      list.querySelector('.is-current')?.scrollIntoView({block:'nearest'});
    }
  };
})();
