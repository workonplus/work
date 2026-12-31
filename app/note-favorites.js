// NOTE-즐겨찾기(요청 5544번, 2026-12-31 사용자 결정): 노트 탭을 열면 맨 먼저 즐겨찾기한 노트가 보인다. '최근'은 그 옆(폰)·아래(PC·폴드) 칸이다.
// 고정은 '그 폴더 안에서 맨 위', 즐겨찾기는 '어느 폴더에 있든 노트 탭 첫 화면' — 서로 건드리지 않는다.
// 저장: 노트 행의 기존 metadata jsonb에 favorite_at(ISO 시각) 하나(고정 pinned_at과 같은 방식, 새 칸·DB 변경 없음). 고치기가 아니라 updated_at은 그대로.
// 이 파일이 맡는 것: ① 즐겨찾기 값 읽기·쓰기 ② 첫 화면에 무엇을 보일지(createNoteHome) ③ 고정·즐겨찾기 켜고 끄기(createNoteMarks). 폰 '최근' 상자와 고정은 basket-notes.js에서 옮겨 왔다.
// 노트 목록 자료와 그리기의 주인은 그대로 basket-notes.js다(여기는 불러 주는 함수와 넘겨받은 값만 쓴다).
import {patchNoteMetadata, setNotePinned, notePinnedAt, plainObject} from './basket-data.js';
import {FAVORITE, FAVORITE_NAME, FAVORITE_PREVIEW, RECENT, RECENT_NAME, noteFavoriteAt} from './note-tree.mjs';
import {ftFolderRowHtml, ftBoxHtml, ftCaretHtml} from './folder-tree-ui.mjs';
import {recentFolded, toggleRecentFolded} from './recent-fold.js';
import {MORE_LABEL} from './fold-chevron.mjs';
import {treeIconHtml, iconSvg} from './tree-icons.js';
import {quickAct, isPending} from './quick-act.js';
import {emptyHtml} from './wait-state.js';

// at: 넣은 시각(ISO), null = 해제. 같은 값이면 쓰지 않는다.
export function setNoteFavorite(note, at, rt = window.KPTURuntime) {
  return patchNoteMetadata(note, metadata => {
    if ((metadata.favorite_at ?? null) === at) return null;
    if (at) metadata.favorite_at = at; else delete metadata.favorite_at;
    return metadata;
  }, rt);
}
const RECENT_MORE = 15;
// 줄 제목 앞 작은 별(고정 핀과 같은 자리·폭이라 줄 높이는 그대로).
export const favoriteMarkHtml = note => noteFavoriteAt(note) ? `<span class="note-pin note-fav" data-note-favorited>${iconSvg('star', {size:12})}<span class="a11y-only">즐겨찾기: </span></span>` : '';
export const favoriteEmptyHtml = () => emptyHtml('즐겨찾기 없음', {attrs:'data-nx-fav-empty', hint:'노트 메뉴에서 [즐겨찾기]를 누르면 여기에 모여요'});
export const favoriteMenuItem = note => ['data-note-favorite', noteFavoriteAt(note) ? '즐겨찾기 해제' : FAVORITE_NAME];

// 첫 화면(폴더에 들어가지 않은 자리)에 보일 것 = 즐겨찾기 | 최근.
//   고르지 않았으면 처음 값: 노트 탭을 새로 열 때 즐겨찾기가 하나라도 있으면 즐겨찾기, 없으면 최근. 한 번 정하면 그 자리에 있는 동안 바뀌지 않는다
//   (마지막 하나를 해제했다고 보던 칸이 저절로 바뀌거나, 최근을 그렸다가 즐겨찾기로 바꾸지 않는다).
//   고른 값이 처음 값과 다르면 주소(?folder=recent·favorite)에 적는다 — 새로고침·뒤로가기로 와도 보던 칸 그대로. 기기 저장 없음.
export function createNoteHome({notes, hasFolders, loaded}) {
  let picked = null, first = null, recentAll = false, favAll = false, favShut = false; // 폰 상자 [더보기]·즐겨찾기 접기는 이번 접속만(새로 열면 즐겨찾기는 늘 펼친 채)
  const any = () => notes().some(noteFavoriteAt);
  const start = () => first ?? (loaded() ? first = any() ? FAVORITE : RECENT : null);
  // 폴더가 하나도 없으면 노트가 이미 한 목록이라 '최근'은 두지 않는다. 그때는 즐겨찾기가 있을 때만 그 칸이 있다(없으면 null = 노트 목록 그대로).
  const tabs = () => hasFolders() ? [FAVORITE, RECENT] : any() ? [FAVORITE] : [];
  const now = () => { const id = picked ?? start(); return tabs().includes(id) ? id : null; };
  return {
    tabs, now,
    is: id => id === FAVORITE || id === RECENT,
    pick(id) { picked = id; },
    place: () => picked && picked !== start() ? picked : null,
    // 노트 화면에 들어올 때: id = 주소에 적힌 칸(없으면 처음 값). fresh = 탭을 새로 여는 때 — 처음 값부터 다시 정한다.
    enter(id, fresh) { picked = id; if (fresh) { first = null; favAll = favShut = false; } },
    reset() { picked = first = null; recentAll = favAll = favShut = false; },
    // PC·폴드 왼쪽 나무 맨 위 줄. 폴더가 아니라 끌어 놓을 곳이 아니다.
    treeHtml: current => tabs().map(id => ftFolderRowHtml({name:id === FAVORITE ? FAVORITE_NAME : RECENT_NAME, depth:0, current:current && now() === id, tree:true, hasContent:false,
      className:id === FAVORITE ? 'nx-favorite-item' : 'nx-recent-item', icon:treeIconHtml(id === FAVORITE ? 'starred' : 'recent', {className:'ft-ico'}),
      rowAttrs:{[id === FAVORITE ? 'data-nx-favorite-item' : 'data-nx-recent-item']:true}, mainAttrs:{'data-nx-open':id}})).join(''),
    // 폰 머리 줄 [즐겨찾기 | 최근]: 지금 칸만 꺾쇠(다시 누르면 접기·펼치기), 다른 칸은 이름만(누르면 그 칸으로).
    paintHead(head, shown) {
      const shut = now() === FAVORITE ? favShut : recentFolded('notes');
      for (const b of head.querySelectorAll('[data-nl-ph-home]')) {
        const id = b.dataset.nlPhHome, on = now() === id;
        b.hidden = !shown || !tabs().includes(id);
        b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-expanded', String(on && !shut));
        b.querySelector('[data-nl-ph-caret]').innerHTML = on ? ftCaretHtml(!shut) : '';
      }
    },
    // 폰 맨 위 상자(NOTE-최근5개 → 나무새기준 ① → NOTE-머리한줄 → 즐겨찾기): 최근은 5줄·[더보기]면 15줄(접기는 서버 view_prefs.recent_folded),
    // 즐겨찾기는 15줄·[더보기]면 모두, 하나도 없으면(칸을 눌러 온 때) 넣는 법 한 줄. 돌려주는 값 = 머리 줄에 이 칸 단추를 보일지.
    paintPhone(box, {favorites, recent, total, rowHtml}) {
      const at = now(), fav = at === FAVORITE, all = fav ? favorites() : [];
      const rows = fav ? (favAll ? all : all.slice(0, FAVORITE_PREVIEW)) : at ? recent(recentAll ? RECENT_MORE : undefined) : [];
      const open = fav ? favAll : recentAll, more = fav ? all.length > FAVORITE_PREVIEW : total > rows.length || recentAll, label = fav ? '즐겨찾기 노트' : '최근 노트';
      box.hidden = fav ? favShut : !rows.length || recentFolded('notes'); box.setAttribute('aria-label', label);
      const foot = more ? `<div class="nx-recent-foot"><button type="button" class="ft-btn ft-box-more" data-nx-recent-more aria-expanded="${open}">${open ? '접기' : MORE_LABEL}</button></div>` : '';
      box.innerHTML = box.hidden ? '' : ftBoxHtml({body:rows.length ? rows.map(r => rowHtml(r)).join('') + foot : favoriteEmptyHtml(), label});
      return fav || rows.length > 0 || !at && tabs().length > 0;
    },
    toggleMore() { if (now() === FAVORITE) favAll = !favAll; else recentAll = !recentAll; },
    // 머리 줄 단추를 누름: 지금 칸이면 접기·펼치기, 다른 칸이면 그 칸으로(접혀 있었으면 펼침).
    press(id) {
      const here = now() === id;
      if (id === FAVORITE) favShut = here && !favShut; else if (here || recentFolded('notes')) toggleRecentFolded('notes');
      if (!here) picked = id;
    },
  };
}

// UI-바로반영(이슈 3885): 고정·즐겨찾기는 누르는 즉시 목록·글 머리가 바뀌고, 서버 쓰기는 quick-act.js 줄로 뒤에서.
//   고정은 폴더 옮기기와 한 줄(key 'note:'), 즐겨찾기는 제 줄(key 'note-fav:') — 한 줄로 묶으면 '마지막 뜻만' 보내는 규칙 때문에 잇따라 누른 고정이 버려진다.
//   두 줄이 같은 노트를 함께 고쳐도 metadata 쓰기는 노트마다 차례대로(basket-data.js metaTurn)라 서로를 지우지 않는다. 서버가 거절하면 되돌리고 '…하지 못했어요 [다시 시도]'.
export function createNoteMarks({rt, scope, noteOf, change, applySaved, blocked, report, toast}) {
  const metaOf = note => (plainObject(note?.metadata) ? note.metadata : {});
  const put = (id, key, value) => change(id, note => { const metadata = {...metaOf(note)}; if (value) metadata[key] = value; else delete metadata[key]; return {...note, metadata}; });
  function toggle(note, {key, line, isOn, send, saved, fail, done}) {
    if (!note || blocked(note)) return;
    const id = note.id, was = isOn(note), on = !was, owner = scope(), at = new Date().toISOString();
    const draw = value => () => { if (owner === scope()) put(id, key, value); };
    void quickAct({key:line + id, apply:draw(on ? at : null), revert:draw(was), fail:fail[on ? 0 : 1],
      send:async opt => { const row = await send(noteOf(id) || note, on ? at : null); if (owner === scope() && opt.latest()) saved(id, row); }});
    report(''); toast(done[on ? 0 : 1]);
  }
  return {
    pin: note => toggle(note, {key:'pinned_at', line:'note:', isOn:notePinnedAt, send:(n, at) => setNotePinned(n, !!at, rt), saved:applySaved,
      fail:['고정하지 못했어요', '고정을 풀지 못했어요'], done:['노트를 맨 위에 고정했어요.', '고정을 풀었어요.']}),
    favorite: note => toggle(note, {key:'favorite_at', line:'note-fav:', isOn:noteFavoriteAt, send:(n, at) => setNoteFavorite(n, at, rt), saved:() => {},
      fail:['즐겨찾기에 넣지 못했어요', '즐겨찾기를 해제하지 못했어요'], done:['즐겨찾기에 넣었어요.', '즐겨찾기를 해제했어요.']}),
    // 다른 쓰기의 서버 답(metadata 통째)을 화면에 합칠 때: 아직 보내는 중인 즐겨찾기는 화면의 값을 둔다(누른 별이 잠깐 사라졌다 돌아오지 않게).
    keep(id, metadata) {
      if (!isPending('note-fav:' + id) || !plainObject(metadata)) return metadata;
      const {favorite_at:_, ...rest} = metadata, mine = noteFavoriteAt(noteOf(id));
      return mine ? {...rest, favorite_at:mine} : rest;
    },
  };
}
