// One owner for shell action labels, independent of the entry route.
// 다른 만드는 단추(.ds-new)의 글자는 index.html·각 화면이 정한다.
import {word} from './brand/brand.mjs';
const button=document.querySelector('#newMeetingBtn');
if(button)button.textContent=word('+ 사업 보고');
