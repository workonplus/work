무엇이 바뀌나: 운영자 작업공간 한 곳을 뺀 모든 작업공간에서 사진 태그·낱말 숨김·닮은 사진·찍은 정보 기록을 새로 쓰거나 지울 수 없고, 업무 자료의 파일 바꾸기·정보(태그·날짜·출처·설명) 고치기·직접 지우기가 거절되며, 자기 AI 연결로 기록 읽기가 닫힙니다. 읽기와 노트·일정·조직·사업의 파일 붙이기는 그대로이고, 운영자 작업공간은 지금과 똑같습니다.
잘못되면: '전체 기능' 표시가 통화 작업공간 한 곳에 정확히 하나가 아니거나, 앞 단계가 적용되지 않았거나, 문지기 함수가 예상과 다르면 멈추고 아무것도 바뀌지 않습니다. 시험 적용·사후 확인이 어긋나도 멈춥니다.
되돌리는 법: 이용자 기능을 다시 여는 것은 SQL Editor에서 한 문장입니다 — `insert into public.app_operator_features (workspace_id, feature) select id, 'full_app' from public.app_workspaces on conflict do nothing;` 구조까지 없애려면 짝 rollback을 SQL Editor 새 창에서 실행합니다.
