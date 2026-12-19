-- 20261220013000_photo_words_pk 적용 뒤 표 파일을 실제로 줄이는 한 줄. SQL Editor 새 창에 이 파일만 붙여 넣고 실행한다(begin·commit·다른 문장을 함께 넣으면 거절된다).
-- 도는 몇 초 동안 이 표의 읽기·쓰기가 기다린다. 실패하거나 멈추면 옛 파일 그대로라 다시 실행하면 된다. 되돌릴 것은 없다(줄은 그대로).
vacuum (full, analyze) public.app_photo_words;
