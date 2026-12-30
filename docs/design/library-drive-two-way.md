# 업무 자료 ↔ 드라이브 자료실: 양방향 (이슈 #5477)

> 드라이브 자료실 나무에서 한 일이 업무 자료를 보고 있으면 1분 안에, 다시 들어오면 바로 보인다. 앱에서 한 일은 전처럼 드라이브로 간다.
> PR 둘로 나눈다. ① 드라이브에서 생긴 폴더·파일이 빠지지 않게(1~3절). ② 휴지통·옮기기·이름·보는 동안 반영(4절부터, ② PR에서 더함).
> 앞 설계: `library-tree.md`, `egress/07-drive-mirror.md`, `egress/11-drive-auto.md`.

## 1. 지금 되는 것과 안 되는 것 (①의 앞, 코드로 확인)

앱 → 드라이브는 `_shared/library-mirror.mjs`(저장 직후·자료실에 들어올 때), 드라이브 → 앱은 `library-files/drive-auto.mjs`(자료실을 열 때·창으로 돌아올 때·폴더를 열 때, 3분 간격)가 한다.

| 드라이브에서 한 일 | 업무 자료에 | 까닭 |
| --- | --- | --- |
| 파일 추가 | 늦게 들어옴(만든 지 10분 뒤 + 다음 확인) | 앱이 올리는 중인 파일과 겹칠까 봐 10분을 기다림(`RECENT_MS`). 열어 두기만 하면 다시 묻지 않음 |
| 새 폴더(짝 폴더 아래) | 들어옴(빈 폴더도) | S70-73b |
| **새 폴더(자료실 바로 아래)** | **안 들어옴** | `planFolders`가 부모가 자료실인 폴더를 건너뜀(그때 지시 범위 밖). 안의 파일은 받는 폴더(잡동사니)로 감 |
| 파일 이름 | 안 바뀜 | 등록된 파일의 이름을 견주는 곳이 없음 |
| 폴더 이름·자리 | 바뀜(자료실에 들어올 때만) | 맞추기의 `won_n`·`won_p` 표식 |
| 내용 고치기 | 크기·읽어 둔 글자가 옛것 | 등록된 파일의 크기를 견주는 곳이 없음 |
| 파일 옮기기 | 폴더 사이만, 앱에서 옮긴 지 30분 안이면 드라이브 쪽을 되돌림 | `followTarget` |
| 휴지통 | 안 바뀜. 폴더는 다음 맞추기가 드라이브 휴지통에서 도로 꺼냄 | 나무 훑기는 '안 보임'만 알고, 맞추기는 '앱에서 되살린 폴더'와 구별하지 못함 |
| 나무 밖으로 옮김 | 자료는 그대로 남고 열림 | 일부러 — 앱 휴지통에 넣으면 30일 뒤 비울 때 옮긴 원본까지 드라이브 휴지통으로 감 |
| 되살리기 | 안 바뀜 | 휴지통과 같음 |

## 2. 폴더 몇 개가 아예 없던 까닭

- **사실(코드)**: 자료실 바로 아래에서 드라이브로 만든 폴더는 비었든 찼든, 언제 만들었든 업무 자료에 생기는 길이 없었다. 앱에서 만든 폴더는 맞추기가 드라이브로 보내므로 양쪽에 있다. 그래서 '나머지는 같고 몇 개만 없음'이 된다.
- 빼낸 가능성
  - 권한(`drive.file`): 그러면 자동 등록이 통째로 쉰다(`scope_missing`). 일부만 빠지지 않는다.
  - 빈 폴더: 폴더는 안의 파일과 상관없이 만든다. 까닭이 아니다.
  - 등록 실패·휴지통의 같은 이름: 여기까지 오지도 않는다. 이름은 보지 않고 짝 번호로만 견준다.
- 코드만으로 다 가리지 못하는 둘은 6절 조회의 개수로 본다: 폴더 이름이 40자를 넘음(DB 이름 규칙) · 업무 자료 휴지통에 있는 폴더의 짝.

## 3. ① 고친 것

- `planFolders`가 자료실 바로 아래 폴더도 만든다(업무 자료 맨 위, 프로젝트 없음, 있던 폴더들 뒤). 맨 위에 이름이 같고 짝 없는 폴더가 있으면 새로 만들지 않고 연결한다.
- 전에 받는 폴더로 갔던 그 안 자료는, 짝이 생기면 지금 있는 따라가기(`planFollow`)가 같은 자료 그대로 제 폴더로 옮긴다(앱에서 옮긴 지 30분이 안 된 것은 다음에).
- 업무 자료 휴지통에 있는 폴더의 짝은 다시 만들지 않는다. 이제 표식으로 어림하지 않고 맞추기가 쓰는 `app_library_trashed_drive_folders`로 안다. 못 읽으면 전처럼 표식이 있는 폴더를 모두 건너뛴다.
- 그대로인 것: 앱 폴더 이름·앱 표식 폴더·비밀값 보관 폴더·회의 녹음 폴더, 40자를 넘는 이름, 한 번에 30개, DB 구조·권한.
- 되풀이 없음: 새 폴더는 짝 번호로 묶이므로 다음 확인·다음 맞추기에서 다시 만들지 않는다.

## 6. 운영에서 볼 것 (개수만, CC)

```sql
-- 읽기 전용. 이름·번호 없이 개수만. 드라이브 색인(app_cloud_items)이 최근에 맞춰진 작업공간에서만 뜻이 있다.
with top as (
  select c.workspace_id, c.item_id, c.name
    from public.app_drive_settings s
    join public.app_cloud_items c on c.workspace_id = s.workspace_id and c.source = 'gd' and c.parent_id = s.library_folder_id
   where c.is_folder and not c.trashed)
select count(*) as drive_top_folders,
       count(*) filter (where live.id is not null) as paired,
       count(*) filter (where live.id is null and gone.id is not null) as pair_in_app_trash,
       count(*) filter (where live.id is null and gone.id is null and (char_length(top.name) > 40 or top.name <> btrim(top.name))) as name_rule,
       count(*) filter (where live.id is null and gone.id is null and char_length(top.name) <= 40 and top.name = btrim(top.name)) as top_only_skipped
  from top
  left join public.app_library_folders live on live.workspace_id = top.workspace_id and live.drive_folder_id = top.item_id and live.deleted_at is null
  left join public.app_library_folders gone on gone.workspace_id = top.workspace_id and gone.drive_folder_id = top.item_id and gone.deleted_at is not null;
```

- ① 배포 전 `top_only_skipped`에 빠진 폴더 수(앱 폴더 포함)가 나오고, 배포하고 자료실을 한 번 연 뒤에는 앱 폴더('할 일 첨부' 등) 수만 남아야 한다. `name_rule`이 있으면 그 폴더는 드라이브에서 이름을 줄여야 들어온다.

## 재발 방지 점검

- RC7-14(화면 DB와 드라이브가 늘 같음): 맨 위 폴더의 새로 만들기·연결·두 번째에는 안 생김·휴지통 짝 시험(`tests/security/library-files-drive-auto.test.mjs` LIBTWO).
- 그 밖 묶음: 화면 모양이 바뀌지 않아 해당 없음.
