// 지어낸 큰 자료실(폴더·자료 수천 개): 셈이 오래 걸리는 화면의 시험 자료. 같은 수를 주면 늘 같은 자료다(난수 씨 고정). 이름은 모두 지어낸 것.
const NAMES = ['가상', '나래', '다솜', '라온', '마루', '바다', '사랑', '아람', '자연', '차돌', '카라', '타래', '파란', '하늘', '누리', '보람', '새벽', '여울', '온새', '한별'];
const BODIES = ['협의회', '위원회', '지부', '분회', '사업단', '모임', '연구회', '본부', '지회', '센터'];
const KINDS = ['합의서', '회의록', '회의자료', '보고서', '명단', '보도자료', '공문', '자료집', '예산', '설문', '안내문', ''];
const TOPICS = ['교섭', '안전', '인력', '교육', '홍보', '총무', '조사', '임금', '복지', '현장', '계획', '점검'];
const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export function bigLibrary({docs: nd = 5000, folders: nf = 1000, seed = 7} = {}) {
  let s = seed;
  const r = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  const folders = [], docs = [], items = [];
  for (let i = 0; i < nf; i++) {
    const top = i < 40, parent = top ? null : folders[r(Math.min(i, 400))].id;
    const name = top ? NAMES[i % 20] + BODIES[i % 10] : TOPICS[r(12)] + ' ' + (r(2) ? NAMES[r(20)] + BODIES[r(10)] : 2015 + r(12) + '년');
    folders.push({id: id('a', i), parent_id: parent, name, sort_order: i * 1024, project_id: null, color: null});
  }
  folders[38].name = '잡동사니'; folders[39].name = '회의 녹음';
  for (let i = 0; i < nd; i++) {
    const words = [NAMES[r(20)] + BODIES[r(10)], r(3) ? 1 + r(40) + '차' : '', TOPICS[r(12)], r(2) ? TOPICS[r(12)] : '', KINDS[r(12)]].filter(Boolean).join(' ');
    docs.push({id: id('d', i), workspace_id: 'workspace-1', title: words + (r(4) ? '' : ` 2026.${1 + r(12)}.${1 + r(28)}`), file_name: `f${i}.${['hwp', 'pdf', 'png', 'xlsx'][r(4)]}`, mime_type: null,
      category: ['정책자료', '회의자료', '기타'][r(3)], tags: [], project_id: null, document_date: '2026-10-01', created_at: new Date(1.76e12 + i * 1e6).toISOString()});
    if (i % 6) items.push({document_id: docs[i].id, folder_id: i % 31 ? folders[r(nf)].id : folders[38].id});
  }
  return {docs, items, folders, receiveId: folders[38].id};
}
