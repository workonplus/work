#!/usr/bin/env bash
# 한 번 부르면 한 묶음(시험 파일 BATCH개)만 돌린다. 끝까지 되풀이해 부른다. 상태는 $S 에.
# 쓰임: SHARDS="1 2 3" bash run.sh   (저장소 폴더에서)
set -u
S=/tmp/e2e-run; mkdir -p "$S"; BATCH=${BATCH:-20}
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers WEB2_TEST_ORIGIN=http://127.0.0.1:8123 APP_E2E_ORIGIN=http://127.0.0.1:8123
curl -fs -o /dev/null http://127.0.0.1:8123/app/ || { (nohup python3 tests/app-e2e/helpers/static-server.py 8123 >/tmp/e2e-http.log 2>&1 &); sleep 2; }
if [ ! -f "$S/todo" ]; then
  ls tests/app-e2e/*.spec.mjs | sort | awk -v want=" $SHARDS " '{ n = (NR - 1) % 16 + 1; if (index(want, " " n " ")) print }' > "$S/all"
  cp "$S/all" "$S/todo"; : > "$S/done"; : > "$S/fail.tsv"; : > "$S/single"; echo 0 > "$S/passed"; echo 0 > "$S/failed"; echo 0 > "$S/skipped"
fi
if [ ! -s "$S/todo" ]; then echo "DONE files=$(wc -l < "$S/all") passed=$(cat "$S/passed") failed=$(cat "$S/failed") skipped=$(cat "$S/skipped")"; exit 0; fi
n=$BATCH; if grep -qxF "$(head -1 "$S/todo")" "$S/single"; then n=1; fi
head -n "$n" "$S/todo" > "$S/now"
rm -f "$S/result.json"
PLAYWRIGHT_JSON_OUTPUT_FILE="$S/result.json" timeout 560 ./node_modules/.bin/playwright test $(cat "$S/now") --browser=chromium --workers=2 --fully-parallel --reporter=line,json > "$S/last.log" 2>&1
code=$?
if [ "$code" = 124 ] || [ ! -s "$S/result.json" ]; then
  if [ "$n" = 1 ]; then
    printf '%s\t%s\t%s\n' "$(cat "$S/now")" "(파일 전체)" "9분 안에 끝나지 않았거나 결과 파일이 없음(code=$code)" >> "$S/fail.tsv"
    echo $(( $(cat "$S/failed") + 1 )) > "$S/failed"; cat "$S/now" >> "$S/done"; tail -n +2 "$S/todo" > "$S/todo.n"; mv "$S/todo.n" "$S/todo"
    echo "TIMEOUT-FILE $(cat "$S/now") left=$(wc -l < "$S/todo")"
  else cat "$S/now" >> "$S/single"; echo "TIMEOUT-BATCH: 이 묶음은 다음부터 파일 하나씩 돌린다 left=$(wc -l < "$S/todo")"; fi
  exit 0
fi
node -e '
const fs=require("fs"),S=process.argv[1],j=JSON.parse(fs.readFileSync(S+"/result.json","utf8"));let p=0,f=0,k=0;const out=[];
const walk=(s,file)=>{for(const sp of s.specs||[])for(const t of sp.tests||[]){const r=t.results||[],last=r[r.length-1]||{};const st=t.status;
 if(st==="skipped")k++;else if(st==="expected")p++;else{f++;const e=(last.error&&last.error.message||(last.errors&&last.errors[0]&&last.errors[0].message)||"").replace(/\u001b\[[0-9;]*m/g,"").split("\n").slice(0,6).join(" ⏎ ").slice(0,500);out.push([sp.file||file,sp.title,(st||"")+": "+e].join("\t"));}}
 for(const c of s.suites||[])walk(c,c.file||file)};
for(const s of j.suites||[])walk(s,s.file);
const add=(n,v)=>fs.writeFileSync(S+"/"+n,String(Number(fs.readFileSync(S+"/"+n,"utf8"))+v));add("passed",p);add("failed",f);add("skipped",k);
if(out.length)fs.appendFileSync(S+"/fail.tsv",out.join("\n")+"\n");console.log("BATCH passed="+p+" failed="+f+" skipped="+k);' "$S"
cat "$S/now" >> "$S/done"; tail -n +"$((n + 1))" "$S/todo" > "$S/todo.n"; mv "$S/todo.n" "$S/todo"
echo "left=$(wc -l < "$S/todo") total-passed=$(cat "$S/passed") total-failed=$(cat "$S/failed")"
