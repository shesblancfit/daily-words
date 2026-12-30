{
const $ = s => document.querySelector(s), app = $('#app'), KEY = 'daily-words-v1';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => ymd(new Date());
const plus = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const GAP = [1, 1, 3, 7, 14, 30, 60];      // 상자 번호별 다음 복습까지의 날수
const KNOWN = 4, REVIEW_MAX = 20, MIN = 5, MAX = 50;
const LEVELS = ['중학 기초', '고1 기본', '모의고사'];

// st: 저장되는 모든 것
const blank = () => ({ v: 1, daily: 12, level: 1, spell: true, decks: [], prog: {}, log: {}, ses: null, draft: null, time: '21:00', talk: {}, tk: null, ex: {}, exlog: {}, es: null, memo: {}, bad: {}, ds: null, ws: null, wk: {}, wday: 0, voice: '' });
let st = blank(), saved = true;
try { const x = JSON.parse(localStorage.getItem(KEY)); if (x && x.v === 1) st = Object.assign(blank(), x); } catch { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); saved = true; } catch { saved = false; } };

// 단어 찾기: w:단어 / i:숙어 / d:단어장id:단어
let map;
const index = () => {
  map = new Map();
  WORDS.forEach((a, l) => a.forEach(x => map.set('w:' + x.w, { ...x, l, en: true })));
  IDIOMS.forEach(x => map.set('i:' + x.w, { ...x, en: true }));
  st.decks.forEach(d => d.words.forEach(x => map.set('d:' + d.id + ':' + x.w, { ...x, deck: d.id, en: /^[a-z]/i.test(x.w), i: /\s/.test(x.w) ? 1 : 0 })));
};
index();
const isNew = k => !st.prog[k];
const pool = () => {                        // 책 단어 → 고른 단계 → 다음 단계 → 앞 단계
  const book = [...map.keys()].filter(k => k[0] === 'd');
  const order = [0, 1, 2].map(i => (st.level + i) % 3);
  const seen = new Set(book.map(k => map.get(k).w.toLowerCase()));
  const w = order.flatMap(l => WORDS[l].map(x => 'w:' + x.w)).filter(k => !seen.has(k.slice(2)));
  const i = IDIOMS.map(x => 'i:' + x.w).filter(k => !seen.has(k.slice(2)));
  return { book: book.filter(isNew), w: w.filter(isNew), i: i.filter(isNew) };
};
const pickNew = n => {
  const p = pool(), out = p.book.slice(0, n);
  const left = n - out.length, ni = Math.min(p.i.length, Math.round(left / 6));
  out.push(...p.w.slice(0, left - ni), ...p.i.slice(0, ni));
  if (out.length < n) out.push(...[...p.w, ...p.i].filter(k => !out.includes(k)).slice(0, n - out.length));
  return out;
};
// 틀린 단어 끝까지: 서로 다른 날 NEED번 연속으로 맞혀야 빠진다. n=연속으로 맞힌 날 수, d=마지막으로 센 날
const NEED = 3;
const badKeys = () => Object.keys(st.bad).filter(k => map.has(k));
const addBad = k => { st.bad[k] = { n: 0, d: today() }; };
const credit = k => { const b = st.bad[k]; if (!b || b.d >= today()) return; b.n++; b.d = today(); if (b.n >= NEED) delete st.bad[k]; };
const dueList = () => {
  const bad = badKeys().filter(k => st.bad[k].d < today());
  return [...bad, ...Object.keys(st.prog).filter(k => map.has(k) && st.prog[k].due <= today() && !bad.includes(k)).sort((a, b) => st.prog[a].due < st.prog[b].due ? -1 : 1)];
};
const doneToday = () => !!st.log[today()];
const streak = () => { let n = 0, d = today(); if (!st.log[d]) d = plus(d, -1); while (st.log[d]) { n++; d = plus(d, -1); } return n; };

// 발음
const canSay = 'speechSynthesis' in window;
// 미국 영어 음성 중 가장 자연스러운 것을 고른다. 한국어 음성으로는 절대 읽지 않는다
const lang = v => v.lang.replace('_', '-').toLowerCase();
const score = v => (lang(v) === 'en-us' ? 100 : 0) + (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 40 : 0) + (/google|online/i.test(v.name) ? 20 : 0) + (/samantha|ava|allison|aria|jenny|guy|zoe|evan/i.test(v.name) ? 10 : 0) - (/espeak|compact|albert|bells|boing|bubbles|cellos|zarvox|trinoids|whisper|jester|organ|superstar|wobble|bad news|good news|fred|junior|ralph|kathy/i.test(v.name) ? 80 : 0);
const voices = () => canSay ? speechSynthesis.getVoices().filter(v => /^en\b/.test(lang(v))).sort((a, b) => score(b) - score(a)) : [];
const noEnglish = () => canSay && speechSynthesis.getVoices().length > 0 && !voices().length;
// 클로드 미리보기에서는 제공되는 영어 음성을, 설치한 앱에서는 폰의 미국 영어 음성을 쓴다
let tts = null, ttsOff = false;
try { window.claude?.use?.('tts').then(x => { tts = x; }).catch(() => { }); } catch { }
// 기본 단어·숙어는 앱에 넣은 미국 발음 파일로 들려준다. 직접 넣은 단어만 아래의 기기 음성을 쓴다
const files = new Set([...WORDS.flat(), ...IDIOMS].map(x => x.w.toLowerCase())), player = new Audio();
player.preload = 'auto';
const audioUrl = t => 'audio/' + t.toLowerCase().replace(/ /g, '-') + '.mp3';
const warm = keys => keys.forEach(k => { const x = map.get(k); if (x && files.has(x.w.toLowerCase())) fetch(audioUrl(x.w)).catch(() => { }); });   // 인터넷이 끊겨도 나오게 미리 받는다
const say = (t, slow) => {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
  if (!files.has(t.toLowerCase())) return sayVoice(t, slow);
  const w = $('#vw'); if (w) w.textContent = '';
  sayNo++; if (canSay && speechSynthesis.speaking) speechSynthesis.cancel();
  const no = sayNo, url = audioUrl(t);
  if (player.getAttribute('src') !== url) player.src = url; else player.currentTime = 0;
  player.preservesPitch = true; player.defaultPlaybackRate = player.playbackRate = slow ? .7 : 1;
  player.play().catch(e => { if (no === sayNo && e.name !== 'AbortError') sayVoice(t, slow); });
};
const sayVoice = (t, slow) => {
  if (ttsOff) return;
  if (!tts) return sayDevice(t, slow);
  tts.speak(t.replace(/~/g, ''), { language: 'en-US', rate: slow ? .7 : 1 }).catch(e => {
    if (e.code === 'not_granted') ttsOff = true;
    else if (['unavailable', 'upstream_error', 'rate_limited'].includes(e.code)) sayDevice(t, slow);
  });
};
let utter = null, sayNo = 0;
const sayDevice = (t, slow) => {
  const w = $('#vw'); if (!canSay) return;
  if (noEnglish()) { if (w) w.textContent = '이 기기에 영어 음성이 없어요. 기기 설정의 텍스트 음성 변환(TTS)에서 영어(미국) 음성을 받아 주세요.'; return; }
  if (w) w.textContent = '';
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }   // 아이폰 무음 모드에서도 나게 요청
  const l = voices(), v = l.find(x => x.voiceURI === st.voice) || l[0], no = ++sayNo;
  // 아이폰은 cancel() 직후의 speak()를 건너뛸 때가 있어, 말하는 중일 때만 멈추고 잠깐 쉰다
  const go = useVoice => {
    if (no !== sayNo) return;
    let on = false;
    utter = new SpeechSynthesisUtterance(t.replace(/~/g, ''));   // 전역에 잡아 두지 않으면 말하기 전에 사라질 수 있다
    utter.lang = useVoice && v ? v.lang.replace('_', '-') : 'en-US'; if (useVoice && v) utter.voice = v;
    utter.rate = slow ? .6 : .95; utter.volume = 1; utter.onstart = utter.onend = () => { on = true; };
    speechSynthesis.resume(); speechSynthesis.speak(utter);
    setTimeout(() => {
      if (on || no !== sayNo) return;
      if (useVoice && v) { speechSynthesis.cancel(); setTimeout(() => go(false), 80); }
      else if ($('#vw')) $('#vw').textContent = '소리를 내지 못했어요. 아래 "소리가 안 나요"를 눌러 확인해 주세요.';
    }, 1800);
  };
  try { if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(() => go(true), 80); } else go(true); } catch { }
};
const HELP = '<details class="sm"><summary>소리가 안 나요</summary><p>1. 아이폰 옆의 무음 스위치(또는 제어 센터의 무음 모드)를 끄세요.<br>2. 발음을 들으면서 음량 올리기 버튼을 눌러 보세요.<br>3. 이어폰이나 블루투스에 연결되어 있는지 보세요.<br>4. 그래도 안 나면 앱을 완전히 닫았다가 다시 여세요.</p></details>';
const sayBtns = '<div class="row" style="justify-content:center"><button data-a="say">미국 발음 듣기</button><button data-a="slow">천천히</button></div><p id="vw" role="status" class="sm red"></p>' + HELP;
if (canSay) { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.('voiceschanged', () => { const e = $('#voice'); if (e) e.innerHTML = voiceOpts(); }); }
const voiceOpts = () => { const l = voices(), c = l.find(x => x.voiceURI === st.voice) || l[0]; return l.length ? l.map(v => `<option value="${esc(v.voiceURI)}" ${v === c ? 'selected' : ''}>${esc(v.name)} (${lang(v) === 'en-us' ? '미국' : esc(v.lang)})</option>`).join('') : '<option value="">폰 기본 영어 음성</option>'; };

// 오늘 학습 만들기
const start = (n, review) => {
  st.ses = { d: today(), news: pickNew(n), rev: review ? dueList().slice(0, REVIEW_MAX) : [], step: 'learn', at: 0, q: [], first: {}, extra: doneToday() };
  if (!st.ses.news.length) quizStart();
  warm([...st.ses.news, ...st.ses.rev]);
  save();
};
// 단계를 바꾸면 하던 학습을 기다리지 않고 바로 새 단계로 간다. 이미 본 단어는 버리지 않고 내일 복습으로 넘긴다
const setLevel = l => {
  if (l === st.level) return '';
  st.level = l; const s = st.ses; let n = 0;
  if (s) {
    const seen = s.step === 'learn' ? s.news.slice(0, s.at) : s.news;
    seen.filter(k => map.has(k) && !st.prog[k]).forEach(k => { st.prog[k] = { b: 0, miss: 0, f: s.d, at: today(), due: plus(today(), 1) }; n++; });
    Object.keys(s.first).filter(id => !s.first[id]).forEach(id => addBad(id.split('|')[0]));
    st.ses = null;
  }
  save();
  return `이제 '${LEVELS[l]}' 단어가 나와요.${n ? ` 앞에서 본 ${n}개는 내일 복습에 나와요.` : ''}`;
};
let slot = 'ses', done = '', missed = [];   // slot: 지금 화면에 띄운 학습. 셋 다 따로 저장되어 언제 나가도 하던 곳에서 이어진다
const drill = keys => { st.ds = { d: today(), drill: true, news: mix(keys || badKeys()).slice(0, REVIEW_MAX), rev: [], step: 'learn', at: 0, q: [], first: {} }; save(); };
const where = s => s.step === 'learn' ? `${s.at + 1}번째 단어부터 이어서` : `시험 ${s.q.length}문제 남음`;
// 주간 총정리: 정한 요일이 되면 지난 7일 동안 처음 외운 것을 모두 한 번씩 시험 본다. 그날 못 하면 할 때까지 남아 있다
const lastWk = () => { let d = today(); while (new Date(d + 'T12:00').getDay() !== st.wday) d = plus(d, -1); return d; };
const weekKeys = () => { const e = lastWk(), b = plus(e, -7); return Object.keys(st.prog).filter(k => { const f = st.prog[k].f || st.prog[k].at; return map.has(k) && f >= b && f < e; }); };
const weekDue = () => !!st.ws || (!Object.keys(st.wk).some(d => d >= lastWk()) && weekKeys().length > 0);
const week = () => { const k = weekKeys(); st.ws = { d: today(), week: true, news: [], rev: [...new Set([...k, ...badKeys()])], step: 'quiz', at: 0, q: [], first: {} }; const old = slot; slot = 'ws'; quizStart(); slot = old; save(); };
const quizStart = () => {
  const s = st[slot], c = mix([...s.news, ...s.rev]).map(k => [k, 'pick']);
  const t = st.spell && !s.week ? mix([...s.news, ...s.rev.filter(k => st.bad[k])].filter(k => map.get(k).en && !map.get(k).i)).map(k => [k, 'type']) : [];
  s.step = 'quiz'; s.q = [...c, ...t]; s.total = s.q.length; s.first = {};
};
const finish = () => {
  const s = st[slot], d = today(), keys = [...s.news, ...s.rev].filter(k => map.has(k));
  let right = 0; const tot = Object.keys(s.first).length;
  Object.values(s.first).forEach(v => right += v);
  const wrong = keys.filter(k => s.first[k + '|pick'] === 0 || s.first[k + '|type'] === 0);
  keys.forEach(k => wrong.includes(k) ? addBad(k) : credit(k));
  if (s.week) {
    st.wk[d] = { r: right, t: tot, x: wrong }; missed = wrong;
    done = wrong.length ? `총정리 끝! ${tot}개 중 ${wrong.length}개를 놓쳤어요.` : `총정리 끝! ${tot}개를 모두 맞혔어요.`;
  }
  if (s.drill || s.week) {
    wrong.forEach(k => { if (st.prog[k]) { st.prog[k].b = 0; st.prog[k].miss++; st.prog[k].due = plus(d, 1); } });
    if (s.drill) done = wrong.length ? `${keys.length}개 중 ${wrong.length}개는 아직 헷갈려요. 내일 시험에 또 나와요.` : '틀렸던 단어를 모두 맞혔어요!';
    st[slot] = null; save(); return;
  }
  keys.forEach(k => {
    const p = st.prog[k] || { b: 0, miss: 0, f: s.d }, bad = wrong.includes(k);
    p.b = bad ? 0 : Math.min(p.b + 1, 6); if (bad) p.miss++; p.due = plus(d, GAP[p.b]); p.at = d; st.prog[k] = p;
  });
  const o = st.log[s.d] || { r: 0, t: 0, n: 0, v: 0, x: [] };   // 자정을 넘겨 끝내도 시작한 날의 기록으로 남긴다
  st.log[s.d] = { r: o.r + right, t: o.t + tot, n: o.n + s.news.length, v: o.v + s.rev.length, x: [...new Set([...o.x, ...wrong])] };
  st[slot] = null; save();
};

// 말하기 복습: 뜻을 보고 영어로 말하면 폰이 듣고 확인한다
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const SAME = { weight: ['wait'], role: ['roll'], principle: ['principal'], peace: ['piece'], source: ['sauce'], waste: ['waist'], affect: ['effect'], effect: ['affect'], brave: ['braved'], lead: ['leed', 'lead'], pain: ['pane'], raise: ['rays'], allow: ['aloe'], virtue: ['virtu'] };
let ears = !!Rec, rec = null, heard = '', tries = 0, tkState = 'ask', tkMsg = '';
const hush = () => { if (rec) { rec.onresult = rec.onerror = rec.onend = null; try { rec.abort(); } catch { } rec = null; } };
const plain = t => t.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
const hit = (w, list) => { const a = [plain(w), ...(SAME[w] || [])]; return list.some(t => a.some(x => (' ' + plain(t) + ' ').includes(' ' + x + ' '))); };
const talkable = () => {
  const t = today(), k = Object.keys(st.prog).filter(k => map.has(k) && map.get(k).en), now = mix(k.filter(k => st.prog[k].at === t));
  const old = mix(k.filter(k => st.prog[k].at !== t)).sort((a, b) => st.prog[a].b - st.prog[b].b);
  return [...now, ...old].slice(0, 15);
};
const isTime = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') >= st.time; };
const alarmUrl = () => { const d = today().replace(/-/g, ''), [h, m] = st.time.split(':').map(Number), e = Math.min(h * 60 + m + 15, 1439), f = (h, m) => String(h).padStart(2, '0') + String(m).padStart(2, '0') + '00'; return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('영단어 말하기 복습') + `&dates=${d}T${f(h, m)}/${d}T${f(e / 60 | 0, e % 60)}&ctz=Asia/Seoul&recur=RRULE:FREQ=DAILY`; };
const talkPanel = () => {
  const n = talkable().length, r = st.talk[today()], [h, m] = st.time.split(':').map(Number);
  const at = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ' ' + m + '분' : ''}`;
  return `<div class="panel"><h2>${r ? '말하기 복습 끝!' : n && isTime() ? '말하기 복습할 시간이에요' : '말하기 복습 ' + at}</h2>
  <p>${r ? `${r.t}개 중 ${r.r}개를 바로 말했어요.` : n ? `외운 것 중 ${n}개를 뜻만 보고 영어로 말해요.` : '오늘 단어를 먼저 외우면 말하기 복습이 열려요.'}</p>
  ${n ? `<button data-a="talk" class="${!r && isTime() ? 'go' : ''}">${st.tk ? `이어서 말하기 (${st.tk.q.filter(k => !(k in st.tk.first)).length}개 남음)` : r ? '한 번 더 하기' : '말하기 시작'}</button>` : ''}</div>`;
};

// 시험 문제: 직접 만든 문제 5개 + 외운 단어로 만든 빈칸 3개. 틀린 문제는 다음 날 다시 나온다
const KIND = { 빈칸: '빈칸에 알맞은 말은?', 연결어: '빈칸에 알맞은 연결어는?', 비슷한말: '비슷한말 고르기', 반대말: '반대말 고르기', 숙어: '빈칸에 알맞은 숙어는?', 어법: '어법상 알맞은 것은?' };
const examPick = () => {
  const t = today(), id = x => x.q + x.t, again = EXAM.filter(x => st.ex[id(x)] && !st.ex[id(x)].ok && st.ex[id(x)].d < t).slice(0, 3);
  const byKind = {}; EXAM.filter(x => !st.ex[id(x)]).forEach(x => (byKind[x.t] ||= []).push(x));
  const fresh = [], left = () => Object.entries(byKind).filter(([, a]) => a.length).sort((a, b) => b[1].length - a[1].length);
  while (fresh.length < 5 - again.length && left().length) for (const [, a] of left()) if (fresh.length < 5 - again.length) fresh.push(a.shift());
  const old = mix(EXAM.filter(x => st.ex[id(x)] && !again.includes(x))).sort((a, b) => st.ex[id(a)].d < st.ex[id(b)].d ? -1 : 1);
  const main = [...again, ...fresh, ...old].slice(0, 5).map(x => ({ ...x, id: id(x) }));
  const seen = Object.keys(st.prog).filter(k => k[0] === 'w' && map.get(k)?.p.includes(map.get(k).w));
  const word = mix(seen).slice(0, 3).map(k => {
    const x = map.get(k), no = [...map.values()].filter(y => y.l === x.l && y.w !== x.w && y.p && !y.i && !y.m.split(', ').some(z => x.m.split(', ').includes(z)) && pos(y) === pos(x));
    return { k, t: '빈칸', q: x.p.replace(x.w, '____') + '  (' + x.k + ')', a: x.w, o: [x.w, ...mix(no).slice(0, 3).map(y => y.w)], e: `${x.w}: ${x.m}` };
  });
  return mix([...main, ...word]).map(x => ({ ...x, o: mix(x.o) }));
};
const examPanel = () => {
  const r = st.exlog[today()], go = live2();
  return `<div class="panel"><h2>${r ? '오늘 시험 문제 끝!' : '시험에 나올 만한 문제'}</h2><p>${r ? `${r.t}문제 중 ${r.r}문제를 맞혔어요.` : '빈칸, 어법, 연결어처럼 고1 시험에 자주 나오는 유형을 풀어요.'}</p><button data-a="exam">${go ? '이어서 풀기' : r ? '더 풀기' : '문제 풀기'}</button></div>`;
};
const pos = x => x.p.startsWith(x.w) && /다$/.test(x.k) ? 'v' : /[한은는의인운된]$/.test(x.m) ? 'a' : 'n';
const badPanel = () => {
  const l = badKeys().sort((a, b) => st.bad[a].n - st.bad[b].n); if (!l.length) return '';
  return `<div class="panel"><h2>끝까지 외울 단어 ${l.length}개</h2><p>서로 다른 날 ${NEED}번 연속으로 맞히면 빠져요. 틀리면 처음부터 다시 세요.</p>
  <ul>${l.slice(0, 5).map(k => `<li><span><b>${esc(map.get(k).w)}</b> ${esc(map.get(k).m)}</span><span class="dots" aria-label="${NEED}번 중 ${st.bad[k].n}번">${'<i class="y"></i>'.repeat(st.bad[k].n)}${'<i></i>'.repeat(NEED - st.bad[k].n)}</span></li>`).join('')}</ul>
<button data-a="drill">${st.ds ? '이어서 하기 (' + where(st.ds) + ')' : '틀린 단어만 다시 외우기'}</button></div>`;
};
// 아이폰: 아직 홈 화면에 설치하지 않았으면 방법을 보여 준다
const isIos = /iPhone|iPod|iPad/.test(navigator.userAgent), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ic = d => `<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const setupPanel = () => {
  if (!isIos || installed || /claude/.test(location.hostname) || window.top !== window) return '';
  const url = location.origin + location.pathname;
  if (/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)) return `<div class="panel guide"><h2>사파리에서 열어 주세요</h2><p>카톡 같은 앱 안에서는 설치할 수 없어요. 사파리로 열면 설치 방법이 나와요.</p>${/KAKAOTALK/i.test(navigator.userAgent) ? `<a class="go" href="kakaotalk://web/openExternal?url=${encodeURIComponent(url)}">사파리로 열기</a>` : ''}<p>안 열리면 주소를 복사해서 사파리 주소창에 붙여 넣으세요.</p><button data-a="link">주소 복사하기</button><p id="lk" role="status" class="sm"></p></div>`;
  return `<div class="panel guide"><h2>홈 화면에 앱으로 설치하기</h2><ol>
  <li>${ic('<path d="M8 10H6v11h12V10h-2M12 15V3M8 7l4-4 4 4"/>')}<span><b>1. 공유 버튼 누르기</b><br>사파리 화면에서 이 모양을 찾으세요. 안 보이면 점 세 개(···)를 먼저 누르세요.</span></li>
  <li>${ic('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>')}<span><b>2. 홈 화면에 추가 누르기</b><br>목록을 위로 밀어 올리면 보여요. 안 보이면 "더 보기"를 누르세요.</span></li>
  <li><img src="icon-180.png" width="40" height="40" alt=""><span><b>3. 추가 누르기</b><br>홈 화면에 생긴 이 그림을 눌러 시작하세요.</span></li></ol>
  <p class="sm dim">여기서 공부한 기록은 설치한 앱으로 옮겨지지 않아요. 꼭 설치한 다음 시작하세요.</p></div>`;
};
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const weekPanel = () => {
  const l = missed.filter(k => map.has(k));
  if (l.length) return `<div class="panel guide"><h2>이번 주에 놓친 것 ${l.length}개</h2><p>${l.map(k => esc(map.get(k).w)).join(', ')}</p><p class="sm dim">끝까지 외울 단어에 넣어 두었어요. 지금 한 번 더 보면 더 오래 기억나요.</p><button class="go" data-a="wkMiss">놓친 것 바로 외우기</button></div>`;
  if (!weekDue()) return '';
  return `<div class="panel guide"><h2>주간 총정리</h2><p>${st.ws ? `시험 ${st.ws.q.length}문제가 남았어요.` : `지난 일주일 동안 외운 것과 자주 틀린 것 ${new Set([...weekKeys(), ...badKeys()]).size}개를 한 번씩 확인해요.`} 나눠서 해도 돼요.</p><button class="go" data-a="week">${st.ws ? '이어서 하기' : '총정리 시작'}</button></div>`;
};
const live2 = () => !!st.es;

// 연상: 그린 그림과 문장, 그리고 아이가 직접 적은 연상
const pic = k => { const x = PICS[k], m = st.memo[k]; return (x ? `<figure><svg viewBox="0 0 240 150" role="img" aria-label="${esc(x.s)}">${x.g}</svg><figcaption>${esc(x.s)}${/\([a-z]+\)/.test(x.s) ? '<br><span class="dim sm">외우기용 말장난이에요. 진짜 발음은 버튼으로 들으세요.</span>' : ''}</figcaption></figure>` : '') + (m ? `<p class="mine">내 연상: ${esc(m)}</p>` : ''); };

let tab = 'home', open = false, lock = false, find = '', filt = 'all', note = '';
const live = () => !!st.ses;
const view = h => { app.innerHTML = h; };
const draw = () => {
  document.body.classList.toggle('busy', ['study', 'talk', 'exam'].includes(tab));
  document.querySelectorAll('#nav button').forEach(b => b.dataset.t === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  ({ home, study, talk, exam, words, log: logs, add })[tab]();
};
const go = t => { hush(); tab = t; open = false; lock = false; note = ''; draw(); scrollTo(0, 0); };

function home() {
  const news = live() ? st.ses.news : pickNew(st.daily), due = live() ? st.ses.rev.length : Math.min(dueList().length, REVIEW_MAX);
  const t = today(), l = st.log[t], n = streak(), all = Object.keys(st.prog).filter(k => map.has(k));
  const idi = news.filter(k => map.get(k)?.i).length, wd = (new Date().getDay() + 6) % 7;
  const known = all.filter(k => st.prog[k].b >= KNOWN).length;
  const face = l && !live()
    ? `<p class="big">오늘 끝!</p><p class="mean">첫 시험 정답률 ${Math.round(l.r / Math.max(l.t, 1) * 100)}%</p><p class="dim">새로 ${l.n}개, 복습 ${l.v}개를 해냈어요.</p>
       <button class="go" data-a="share">결과 보내기</button><button class="txt" data-a="more">5개 더 외우기</button>`
    : `<p class="mean">${live() && st.ses.d < today() ? '이어서 외울 것' : '오늘 새로 외울 것'}</p>${live() ? `<p class="num">${news.length}</p>` : `<div class="pick"><button data-a="num" data-d="-1" aria-label="한 개 줄이기" ${st.daily <= MIN ? 'disabled' : ''}>−</button><p class="num" aria-live="polite">${news.length}</p><button data-a="num" data-d="1" aria-label="한 개 늘리기" ${st.daily >= MAX ? 'disabled' : ''}>+</button></div>`}
       <div class="steps"><div><b>${news.length - idi}</b>단어</div><div><b>${idi}</b>숙어</div><div><b>${due}</b>복습</div></div>
       <button class="go" data-a="start" ${news.length + due ? '' : 'disabled'}>${live() ? '이어서 하기' : '시작하기'}</button>${live() ? `<p class="sm dim">${st.ses.d < today() ? '지난번에 하던 학습이에요. ' : ''}${where(st.ses)}</p>` : ''}`;
  view(`<div class="row sp"><h1>${n ? n + '일째 이어 가는 중' : '오늘부터 1일'}</h1></div>${setupPanel()}
  <div class="ring"><div class="face"><span class="hole"></span>${face}</div><span class="loop"></span></div>
  <p id="note" role="status" class="sm">${esc(note)}</p>
  <div class="panel"><h2>외우는 단계</h2><div class="seg">${LEVELS.map((x, i) => `<button data-a="set" data-k="level" data-v="${i}" aria-pressed="${st.level === i}">${x}</button>`).join('')}</div><p class="sm dim">누르면 바로 그 단계의 단어로 바뀌어요. 외운 기록은 그대로 남아요.</p></div>${weekPanel()}${badPanel()}${examPanel()}${talkPanel()}
  <div class="panel"><h2>이번 주</h2><div class="week">${'월화수목금토일'.split('').map((c, i) => { const d = plus(t, i - wd); return `<div class="day ${st.log[d] ? 'on' : i > wd ? 'off' : ''} ${i === wd ? 'now' : ''}">${c}<br>${+d.slice(8)}</div>`; }).join('')}</div>
  <div><div class="row sp"><b>지금까지 외운 단어</b><b>${all.length} / ${map.size}</b></div><div class="bar" style="margin-top:8px"><i style="width:${all.length / map.size * 100}%"></i></div><p class="sm dim" style="margin-top:8px">그중 ${known}개는 여러 번 맞혀서 오래 기억하는 단어예요.</p></div></div>
  ${saved ? '' : '<p class="red">이 화면에서는 기록이 저장되지 않아요. 앱을 닫으면 처음부터 다시 시작해요.</p>'}`);
}

function study() {
  const s = st[slot];
  if (!s) return go('home');
  const top = p => `<div class="top"><button data-a="quit" aria-label="나가기">나가기</button><div class="bar"><i style="width:${p}%"></i></div></div>`;
  if (s.step === 'learn') {
    const k = s.news[s.at], x = map.get(k);
    view(top(s.at / s.news.length * 100) + `<p><b>${s.at + 1} / ${s.news.length}</b> ${x.i ? '숙어' : '단어'}</p>
    <div class="ring"><div class="face"><span class="hole"></span><p class="big">${esc(x.w)}</p>
    ${x.en ? sayBtns : ''}
    ${open ? `<p class="mean">${esc(x.m)}</p>${x.p ? `<p><b>${esc(x.p)}</b><br><span class="dim">${esc(x.k)}</span></p>` : ''}${pic(k)}` : '<p class="dim">뜻을 먼저 떠올려 보세요.</p>'}</div><span class="loop"></span></div>
    ${open ? `<label class="sm">나만의 연상 적기<input id="memo" value="${esc(st.memo[k] || '')}" placeholder="웃기거나 이상할수록 잘 기억나요" autocomplete="off" maxlength="80"></label><button class="go" data-a="next">${s.at + 1 < s.news.length ? '다음 단어' : '시험 보기'}</button>` : '<button class="go" data-a="flip">뜻 보기</button>'}
    <div class="row sp">${s.at ? '<button class="txt" data-a="prev">이전 단어</button>' : '<span></span>'}${s.drill ? '' : '<button class="txt" data-a="known">이미 아는 단어예요</button>'}</div>`);
    return;
  }
  const [k, type] = s.q[0], x = map.get(k), left = s.q.length, p = Math.max(0, (s.total - left) / s.total * 100);
  if (type === 'type') {
    view(top(p) + `<p class="mean" style="text-align:center;margin-top:20px">${esc(x.m)}</p>
    <p class="dim" style="text-align:center">${esc(x.w[0])}로 시작하는 ${x.w.length}글자 단어를 쓰세요.</p>
    <form id="f" class="opts"><input id="sp" aria-label="영어 단어 쓰기" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email"><button class="go">확인</button></form><div id="fb" role="status" class="opts"></div>`);
    $('#sp').focus();
    return;
  }
  const same = [...map].filter(([a, y]) => a !== k && !!y.i === !!x.i && y.en === x.en && y.m !== x.m && !y.m.split(', ').some(z => x.m.split(', ').includes(z)));
  const near = same.filter(([, y]) => (y.deck || y.l) === (x.deck || x.l)), base = near.length > 2 ? near : same;
  const ms = [...new Set(mix(base).map(([, y]) => y.m))].slice(0, 3);
  view(top(p) + `<div style="text-align:center;padding:24px 0;display:grid;gap:12px;justify-items:center"><p class="big">${esc(x.w)}</p>${x.en ? sayBtns : ''}<p class="dim">알맞은 뜻을 고르세요.</p></div>
  <div class="opts">${mix([x.m, ...ms]).map(m => `<button class="opt" data-a="ans" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div><div id="fb" role="status" class="opts"></div>`);
}
const mark = ok => {                          // 처음 답만 점수에 들어가고, 틀리면 맞힐 때까지 다시 나온다
  const s = st[slot], item = s.q.shift(), id = item.join('|');
  if (!(id in s.first)) s.first[id] = ok ? 1 : 0;
  if (!ok) s.q.splice(Math.min(3, s.q.length), 0, item);
  if (!s.q.length) { finish(); } else save();
};
let sayKey = '';
const feedback = (ok, x, key) => {
  sayKey = key;
  $('#fb').innerHTML = `<p class="mean ${ok ? '' : 'red'}">${ok ? '맞았어요' : `${esc(x.w)} = ${esc(x.m)}`}</p>${ok ? '' : `<p>${x.p ? esc(x.p) + ' ' + esc(x.k) + '<br>' : ''}<span class="dim">조금 뒤에 다시 물어볼게요.</span></p>${pic(key)}`}<button class="go" data-a="cont" id="cont">계속</button>`;
  $('#cont').focus({ preventScroll: true }); $('#cont').scrollIntoView({ block: 'nearest' });
};

function exam() {
  const s = st.es; if (!s) return go('home');
  const top = `<div class="top"><button data-a="quit">나가기</button><div class="bar"><i style="width:${s.at / s.q.length * 100}%"></i></div></div>`;
  if (s.at >= s.q.length) {
    const bad = s.q.filter((x, i) => s.ans[i] !== x.a);
    view(`<h1>${s.q.length}문제 중 ${s.q.length - bad.length}문제 정답</h1><div class="panel"><h2>${bad.length ? '틀린 문제 다시 보기' : '모두 맞혔어요!'}</h2>${bad.length ? `<ul>${bad.map(x => `<li style="display:block"><b>${esc(x.q)}</b><br>정답: <b>${esc(x.a)}</b><br><span class="dim">${esc(x.e)}</span></li>`).join('')}</ul>` : '<p>내일은 새로운 문제가 나와요.</p>'}</div><button class="go" data-a="exEnd">끝내기</button>`);
    return;
  }
  const x = s.q[s.at], mine = s.ans[s.at];
  view(top + `<p><b>${s.at + 1} / ${s.q.length}</b> ${KIND[x.t]}</p><div class="panel"><p class="mean" style="font-weight:600">${esc(x.q)}</p></div>
  <div class="opts">${x.o.map((o, i) => `<button class="opt ${mine ? o === x.a ? 'good' : o === mine ? 'bad' : '' : ''}" data-a="exAns" data-i="${i}" ${mine ? 'disabled' : ''}>${i + 1}. ${esc(o)}</button>`).join('')}</div>
  ${mine ? `<div class="panel" role="status"><b class="${mine === x.a ? '' : 'red'}">${mine === x.a ? '맞았어요' : '정답: ' + esc(x.a)}</b><p>${esc(x.e)}</p></div><button class="go" id="exn" data-a="exNext">${s.at + 1 < s.q.length ? '다음 문제' : '결과 보기'}</button>` : ''}`);
  if (mine) { $('#exn').focus({ preventScroll: true }); $('#exn').scrollIntoView({ block: 'nearest' }); }
}
function talk() {
  const s = st.tk; if (!s || !s.q.length) return go('home');
  const x = map.get(s.q[0]), end = tkState === 'good' || tkState === 'bad';
  view(`<div class="top"><button data-a="quit">나가기</button><div class="bar"><i style="width:${(s.total - s.q.length) / s.total * 100}%"></i></div></div>
  <p><b>${s.total - s.q.length + 1} / ${s.total}</b> 영어로 말해 보세요</p>
  <div class="ring"><div class="face"><span class="hole"></span><p class="big" style="font-size:32px">${esc(x.m)}</p>
  ${end || tkState === 'check' ? `<p class="big">${esc(x.w)}</p>${x.p ? `<p class="dim">${esc(x.p)}</p>` : ''}` : `<p class="dim">${x.i ? '숙어' : esc(x.w[0]) + '로 시작하는 단어'}</p>`}
  <p role="status" class="${tkState === 'bad' ? 'red' : ''}">${esc(tkMsg)}</p></div><span class="loop"></span></div>
  ${end ? `${tkState === 'bad' ? '<button data-a="sayT">미국 발음 듣고 따라 말하기</button><p id="vw" role="status" class="sm red"></p>' : ''}<button class="go" data-a="tkNext">계속</button>`
    : tkState === 'check' ? '<button class="go" data-a="self" data-v="1">맞게 말했어요</button><button data-a="self" data-v="0">틀렸어요</button>'
    : ears ? `<button class="go" data-a="mic" ${tkState === 'on' ? 'disabled' : ''}>${tkState === 'on' ? '듣고 있어요' : '누르고 말하기'}</button><button class="txt" data-a="idk">모르겠어요</button>`
    : '<p>이 화면에서는 음성 인식을 쓸 수 없어요. 소리 내어 말한 다음 정답을 확인하세요.</p><button class="go" data-a="check">말했어요, 정답 보기</button>'}`);
}
const tkMark = (ok, msg) => {
  const s = st.tk, k = s.q[0]; if (!ok) addBad(k); s.first[k] = ok ? 1 : 0; tkState = ok ? 'good' : 'bad'; tkMsg = msg;
  if (!ok) { const p = st.prog[k]; p.miss++; p.b = Math.min(p.b, 1); p.due = plus(today(), 1); }
  save(); draw();
};

const status = k => { const p = st.prog[k]; return !p ? '아직' : p.b >= KNOWN ? '외움' : p.b === 0 ? '헷갈림' : '외우는 중'; };
const listHtml = () => {
  const q = find.trim().toLowerCase();
  const a = [...map].filter(([k, x]) => (filt === 'all' || (filt === 'i' ? x.i : filt === 'd' ? x.deck : filt === 'bad' ? st.bad[k] : status(k) === filt)) && (!q || x.w.toLowerCase().includes(q) || x.m.includes(q)));
  return `<p class="sm dim">${a.length}개${a.length > 80 ? ' 중 앞의 80개예요. 검색하면 더 빨리 찾아요.' : ''}</p><ul>${a.slice(0, 80).map(([k, x]) => `<li><span><b>${esc(x.w)}</b><br>${esc(x.m)}</span><span class="sm ${status(k) === '헷갈림' ? 'red' : 'dim'}" style="flex:none">${status(k)}</span></li>`).join('') || '<li>여기에 해당하는 단어가 없어요.</li>'}</ul>`;
};
function words() {
  view(`<h1>단어장</h1>
  <div class="panel"><h2>책·교과서 단어</h2><p>학교 교과서나 단어책의 단어를 넣으면 기본 단어보다 먼저 외워요. 사회나 과학 용어도 넣을 수 있어요.</p>
  ${st.decks.length ? `<ul>${st.decks.map(d => `<li><span><b>${esc(d.name)}</b><br><span class="dim">${d.words.filter(x => st.prog['d:' + d.id + ':' + x.w]).length} / ${d.words.length}개 외움</span></span><button data-a="edit" data-id="${d.id}">고치기</button></li>`).join('')}</ul>` : ''}
  <button class="go" data-a="new">단어 넣기</button></div>
  <div class="panel"><label>단어 검색<input id="find" type="search" value="${esc(find)}" autocomplete="off"></label>
  <label>보기<select id="filt">${[['all', '전체'], ['bad', '끝까지 외울 것'], ['헷갈림', '헷갈리는 것'], ['외우는 중', '외우는 중'], ['외움', '외운 것'], ['아직', '아직 안 배운 것'], ['i', '숙어'], ['d', '책 단어']].map(([v, t]) => `<option value="${v}" ${v === filt ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <div id="list">${listHtml()}</div></div>`);
}

// "take care of 돌보다" 또는 "삼권 분립 = 권력을 셋으로 나눔"
const parse = t => {
  const out = [], bad = [], seen = new Set();
  t.split('\n').forEach(l => {
    l = l.trim().replace(/^\d+\s*[.)]\s*/, ''); if (!l) return;
    let m = l.match(/^(.+?)\s*(?:\t|=|\|)\s*(.+)$/);
    if (!m) { const i = l.search(/[~(]*[가-힣]/); if (i > 0 && /[a-z]/i.test(l.slice(0, i))) m = [0, l.slice(0, i), l.slice(i)]; }
    const w = m && m[1].trim().replace(/[:\-,]$/, '').trim(), k = m && m[2].trim();
    if (!w || !k) bad.push(l); else if (!seen.has(w)) { seen.add(w); out.push({ w, m: k }); }
  });
  return { out, bad };
};
const count = () => {
  const { out, bad } = parse(st.draft.text);
  $('#cnt').innerHTML = `${out.length}개를 읽었어요.${bad.length ? `<br><span class="red">뜻을 찾지 못한 줄: ${esc(bad.slice(0, 3).join(' / '))}</span>` : ''}`;
};
function add() {
  const d = st.draft;
  view(`<h1>${d.id ? '단어 고치기' : '단어 넣기'}</h1><div class="panel">
  <label>이름<input id="dn" value="${esc(d.name)}" placeholder="예: 영어 교과서 1과" autocomplete="off"></label>
  <label>단어와 뜻<textarea id="dt" placeholder="achieve 이루다&#10;take care of 돌보다&#10;삼권 분립 = 권력을 셋으로 나눔" spellcheck="false">${esc(d.text)}</textarea></label>
  <p class="sm dim">한 줄에 하나씩 쓰세요. 한글 용어는 용어와 뜻 사이에 = 를 넣어 주세요.</p><p id="cnt" role="status"></p>
  <button class="go" data-a="saveDeck">저장</button><div class="row sp"><button class="txt" data-a="cancel">취소</button>${d.id ? '<button class="txt red" data-a="delDeck">이 단어 묶음 지우기</button>' : ''}</div></div>`);
  count();
}

function logs() {
  const days = [...new Set([st.log, st.wk, st.exlog, st.talk].flatMap(Object.keys))].sort().reverse(), miss = Object.keys(st.prog).filter(k => map.has(k) && st.prog[k].miss > 1).sort((a, b) => st.prog[b].miss - st.prog[a].miss).slice(0, 10);
  const seg = (k, a) => `<div class="seg">${a.map(([v, t]) => `<button data-a="set" data-k="${k}" data-v="${v}" aria-pressed="${st[k] == v}">${t}</button>`).join('')}</div>`;
  view(`<h1>기록</h1>
  <div class="panel"><h2>날짜별 결과</h2>${days.length ? `<ul>${days.slice(0, 30).map(d => { const l = st.log[d], p = l ? Math.round(l.r / Math.max(l.t, 1) * 100) : 100; return `<li><span><b>${+d.slice(5, 7)}월 ${+d.slice(8)}일</b><br><span class="dim">${l ? `새로 ${l.n}개, 복습 ${l.v}개` : '새 단어 학습은 안 함'}${st.talk[d] ? `<br>말하기 ${st.talk[d].t}개 중 ${st.talk[d].r}개${st.talk[d].self ? ' (스스로 채점)' : ''}` : ''}${st.exlog[d] ? `<br>시험 문제 ${st.exlog[d].t}개 중 ${st.exlog[d].r}개` : ''}${st.wk[d] ? `<br>주간 총정리 ${st.wk[d].t}개 중 ${st.wk[d].r}개` : ''}</span></span><b class="${p < 80 ? 'red' : ''}">${l ? p + '%' : ''}</b></li>`; }).join('')}</ul>${Object.keys(st.log).length ? '<button data-a="share">최근 결과 보내기</button>' : ''}<p id="note" role="status" class="sm">${esc(note)}</p>` : '<p>오늘 단어를 끝내면 첫 기록이 생겨요.</p>'}</div>
  ${miss.length ? `<div class="panel"><h2>자주 틀리는 단어</h2><ul>${miss.map(k => `<li><span><b>${esc(map.get(k).w)}</b><br>${esc(map.get(k).m)}</span><span class="red">${st.prog[k].miss}번</span></li>`).join('')}</ul></div>` : ''}
  <div class="panel"><h2>설정</h2><b>하루에 새로 외울 개수</b><div class="pick"><button data-a="num" data-d="-1" aria-label="한 개 줄이기" ${st.daily <= MIN ? 'disabled' : ''}>−</button><b class="big">${st.daily}개</b><button data-a="num" data-d="1" aria-label="한 개 늘리기" ${st.daily >= MAX ? 'disabled' : ''}>+</button></div>${seg('daily', [5, 10, 15, 20, 30].map(n => [n, n + '개']))}<b>외우는 단계</b>${seg('level', LEVELS.map((t, i) => [i, t]))}<b>영어로 써 보는 시험</b>${seg('spell', [[true, '하기'], [false, '안 하기']])}${canSay ? `<label>직접 넣은 단어를 읽는 음성<select id="voice">${voiceOpts()}</select></label><button data-a="tryVoice">들어 보기</button><p id="vw" role="status" class="sm red"></p>` : ''}<label>주간 총정리 요일<select id="wd">${DAYS.map((d, i) => `<option value="${i}" ${i === st.wday ? 'selected' : ''}>${d}요일</option>`).join('')}</select></label><label>말하기 복습 시간<input id="tm" type="time" value="${esc(st.time)}"></label><p class="sm">이 시간이 되면 첫 화면에 말하기 복습이 크게 나와요. 앱을 닫아 두어도 알림을 받으려면 <a id="al" href="${esc(alarmUrl())}" target="_blank" rel="noopener" style="color:inherit;font-weight:700">구글 캘린더에 매일 알림 넣기</a>를 누르거나 폰 알람을 맞추세요.</p><p class="sm dim">단계는 바로 바뀌고, 개수와 쓰기 시험은 다음 학습부터 바뀌어요.</p></div>
  <div class="panel"><h2>기록 옮기기</h2><p>폰을 바꿀 때 기록을 복사해 두고, 새 폰에서 붙여 넣으세요.</p><button data-a="copy">기록 복사하기</button><label>복사한 기록<textarea id="imp" style="min-height:80px"></textarea></label><button data-a="load">이 기록으로 바꾸기</button><p id="mv" role="status"></p></div>`);
}

const shareText = () => {
  const d = Object.keys(st.log).sort().pop(), l = st.log[d], x = l.x.filter(k => map.has(k)).map(k => map.get(k).w);
  return `[매일 영단어] ${+d.slice(5, 7)}월 ${+d.slice(8)}일\n새로 외운 것 ${l.n}개, 복습 ${l.v}개\n첫 시험 정답률 ${Math.round(l.r / Math.max(l.t, 1) * 100)}% (${l.t}문제 중 ${l.r}개)${st.talk[d] ? `\n말하기 ${st.talk[d].t}개 중 ${st.talk[d].r}개${st.talk[d].self ? ' (스스로 채점)' : ''}` : ''}${st.exlog[d] ? `\n시험 문제 ${st.exlog[d].t}개 중 ${st.exlog[d].r}개` : ''}${st.wk[d] ? `\n주간 총정리 ${st.wk[d].t}개 중 ${st.wk[d].r}개` : ''}${badKeys().length ? `\n끝까지 외울 단어 ${badKeys().length}개 남음` : ''}\n${streak()}일 연속${x.length ? '\n틀린 단어: ' + x.join(', ') : ''}`;
};
const copy = async (t, el, ok) => { try { await navigator.clipboard.writeText(t); el.textContent = ok; } catch { el.textContent = '복사하지 못했어요. 아래 글을 길게 눌러 복사하세요.\n' + t; el.style.whiteSpace = 'pre-wrap'; el.style.userSelect = 'text'; } };

const act = {
  exam() { if (!live2()) { st.es = { d: today(), q: examPick(), at: 0, ans: [] }; save(); } go('exam'); },
  exAns(b) { const s = st.es, x = s.q[s.at]; if (s.ans[s.at]) return; s.ans[s.at] = x.o[+b.dataset.i]; const ok = s.ans[s.at] === x.a;
    if (x.k && !ok) addBad(x.k);
    if (x.id) { const e = st.ex[x.id]; st.ex[x.id] = !ok ? { ok: false, n: 0, d: today() } : e && !e.ok ? { ok: (e.n || 0) + (e.d < today() ? 1 : 0) >= NEED, n: (e.n || 0) + (e.d < today() ? 1 : 0), d: today() } : { ok: true, d: today() }; }
    save(); draw(); },
  exNext() {
    const s = st.es; s.at++;
    if (s.at === s.q.length) { const o = st.exlog[today()] || { r: 0, t: 0 }; st.exlog[today()] = { r: o.r + s.q.filter((x, i) => s.ans[i] === x.a).length, t: o.t + s.q.length }; }
    save(); draw(); scrollTo(0, 0);
  },
  exEnd() { st.es = null; save(); go('home'); },
  talk() {
    tkState = 'ask'; tkMsg = ''; tries = 0;
    if (st.tk) { st.tk.q = st.tk.q.filter(k => map.has(k) && st.prog[k]); go('talk'); if (!st.tk.q.length || st.tk.q[0] in st.tk.first) act.tkNext(); return; }
    const q = talkable(); st.tk = { q, total: q.length, first: {} }; tkState = 'ask'; tkMsg = ''; tries = 0; save(); go('talk'); },
  mic() {
    hush(); sayNo++; player.pause(); if (canSay) speechSynthesis.cancel();
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { }
    tts?.stop().catch(() => { });
    const x = map.get(st.tk.q[0]); let got = false;
    try { rec = new Rec(); } catch { ears = false; return draw(); }
    rec.lang = 'en-US'; rec.maxAlternatives = 5; rec.interimResults = false;
    rec.onresult = e => {
      got = true; const l = [...e.results[0]].map(a => a.transcript); rec = null;
      if (hit(x.w, l)) tkMark(true, '맞았어요');
      else if (++tries >= 3) tkMark(false, `"${l[0]}"로 들렸어요.`);
      else { tkState = 'ask'; tkMsg = `"${l[0]}"로 들렸어요. 다시 말해 보세요.`; draw(); }
    };
    rec.onerror = e => {
      got = true; rec = null; tkState = 'ask';
      if (e.error === 'no-speech' || e.error === 'aborted') tkMsg = '소리가 안 들렸어요. 다시 눌러서 말해 보세요.'; else { ears = false; tkMsg = ''; }
      draw();
    };
    rec.onend = () => { if (!got) { rec = null; tkState = 'ask'; tkMsg = '소리가 안 들렸어요. 다시 눌러서 말해 보세요.'; draw(); } };
    const mine = rec;
    setTimeout(() => { if (rec === mine && tab === 'talk') { hush(); ears = false; tkState = 'ask'; tkMsg = ''; draw(); } }, 15000);   // 설치한 아이폰 앱에서 응답이 없으면 스스로 채점으로 바꾼다
    try { rec.start(); tkState = 'on'; tkMsg = ''; } catch { rec = null; ears = false; }
    draw();
  },
  idk() { hush(); tkMark(false, '괜찮아요. 내일 다시 나와요.'); },
  check() { tkState = 'check'; draw(); },
  self(b) { st.tk.self = true; tkMark(b.dataset.v === '1', b.dataset.v === '1' ? '잘했어요' : '내일 다시 나와요.'); },
  sayT() { say(map.get(st.tk.q[0]).w); },
  tkNext() {
    const s = st.tk; s.q.shift(); tkState = 'ask'; tkMsg = ''; tries = 0;
    if (!s.q.length) { if (!st.talk[today()]) st.talk[today()] = { r: Object.values(s.first).reduce((a, b) => a + b, 0), t: s.total, self: !!s.self }; st.tk = null; save(); return go('home'); }
    save(); draw();
  },
  start() { slot = 'ses'; missed = []; if (!live()) start(st.daily, true); go('study'); },
  more() { slot = 'ses'; start(5, false); go('study'); },
  link() { copy(location.origin + location.pathname, $('#lk'), '주소를 복사했어요. 사파리에 붙여 넣으세요.'); },
  quit() { go('home'); },
  drill() { slot = 'ds'; if (!st.ds) drill(); go('study'); },
  week() { if (!st.ws) week(); slot = 'ws'; go('study'); },
  wkMiss() { drill(missed.filter(k => map.has(k))); missed = []; slot = 'ds'; go('study'); },
  say(b, slow) { const s = st[slot], k = s.step === 'learn' ? s.news[s.at] : lock ? sayKey : s.q[0][0]; say(map.get(k).w, slow); },
  slow() { act.say(0, true); },
  tryVoice() { sayVoice('I look forward to the trip.'); },
  flip() { open = true; draw(); const x = map.get(st[slot].news[st[slot].at]); if (x.en) say(x.w); },
  next() { const s = st[slot]; open = false; if (++s.at >= s.news.length) quizStart(); save(); draw(); scrollTo(0, 0); },
  prev() { st[slot].at--; open = false; save(); draw(); },
  known() {                                   // 아는 단어는 일주일 뒤 확인하고, 다른 새 단어로 바꾼다
    const s = st[slot], k = s.news[s.at];
    st.prog[k] = { b: 3, miss: 0, due: plus(today(), 7) };
    const p = pool(), cand = [...p.book, ...(map.get(k).i ? [...p.i, ...p.w] : [...p.w, ...p.i])].find(c => !s.news.includes(c));
    if (cand) s.news[s.at] = cand; else s.news.splice(s.at, 1);
    if (!s.news.length && !s.rev.length) { st[slot] = null; save(); return go('home'); }
    if (s.at >= s.news.length) quizStart();
    open = false; save(); draw();
  },
  ans(b) {
    if (lock) return; lock = true;
    const key = st[slot].q[0][0], x = map.get(key), ok = b.dataset.m === x.m;
    document.querySelectorAll('.opt').forEach(o => { o.disabled = true; if (o.dataset.m === x.m) o.classList.add('good'); });
    if (!ok) b.classList.add('bad');
    mark(ok); feedback(ok, x, key);
  },
  cont() { lock = false; if (!st[slot]) { go('home'); if (done) { note = done; done = ''; draw(); } return; } draw(); scrollTo(0, 0); },
  async share() {
    const t = shareText();
    if (navigator.share) { try { await navigator.share({ text: t }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copy(t, $('#note'), '결과를 복사했어요. 카톡에 붙여 넣어 보내세요.');
  },
  num(b) { st.daily = Math.min(MAX, Math.max(MIN, st.daily + +b.dataset.d)); save(); const y = scrollY; draw(); scrollTo(0, y); $(`[data-a=num][data-d="${b.dataset.d}"]`)?.focus({ preventScroll: true }); },
  set(b) { const k = b.dataset.k, v = b.dataset.v; if (k === 'level') note = setLevel(+v) || note; else st[k] = k === 'spell' ? v === 'true' : +v; save(); const y = scrollY; draw(); scrollTo(0, y); },
  new() { if (!st.draft || st.draft.id) st.draft = { id: '', name: '', text: '' }; go('add'); },
  edit(b) { const d = st.decks.find(x => x.id === b.dataset.id); st.draft = { id: d.id, name: d.name, text: d.words.map(x => x.w + ' = ' + x.m).join('\n') }; go('add'); },
  cancel() { st.draft = null; save(); go('words'); },
  saveDeck() {
    const { out } = parse(st.draft.text);
    if (!out.length) { $('#cnt').innerHTML = '<span class="red">단어와 뜻을 한 줄 이상 써 주세요.</span>'; return; }
    const d = { id: st.draft.id || Date.now().toString(36), name: st.draft.name.trim() || '내 단어', words: out };
    const i = st.decks.findIndex(x => x.id === d.id); i < 0 ? st.decks.push(d) : st.decks[i] = d;
    st.draft = null; reset(); go('words');
  },
  delDeck(b) { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = '한 번 더 누르면 지워져요'; return; } const id = st.draft.id; st.decks = st.decks.filter(d => d.id !== id); Object.keys(st.prog).forEach(k => k.startsWith('d:' + id + ':') && (delete st.prog[k], delete st.bad[k])); st.draft = null; reset(); go('words'); },
  copy() { copy(JSON.stringify(st), $('#mv'), '기록을 복사했어요.'); },
  load() { try { const x = JSON.parse($('#imp').value); if (x.v !== 1 || !x.prog || !Array.isArray(x.decks)) throw 0; st = Object.assign(blank(), x); index(); save(); go('home'); } catch { $('#mv').textContent = '기록을 읽지 못했어요. 복사한 글 전체를 붙여 넣어 주세요.'; } }
};
// 단어 묶음이 바뀌어도 하던 학습은 그대로 둔다. 하던 학습에 있던 단어가 지워졌을 때만 새로 뽑는다
const reset = () => {
  index(); const ok = k => map.has(k);
  ['ses', 'ds', 'ws'].forEach(n => { const s = st[n]; if (!s || [...s.news, ...s.rev, ...s.q.map(x => x[0])].every(ok)) return; st[n] = null; });
  if (st.tk) { st.tk.q = st.tk.q.filter(ok); if (!st.tk.q.length) st.tk = null; }
  save();
};

// 예전에는 중학 기초부터 시작했다. 고등학생용이므로 한 번만 고1 기본으로 옮긴다 (첫 화면에서 되돌릴 수 있다)
if (!st.lv) { if (st.level === 0) note = setLevel(1); st.lv = 1; save(); }

document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) go(b.dataset.t); else if (b.dataset.a) act[b.dataset.a](b); });
document.addEventListener('submit', e => {
  e.preventDefault(); if (lock) return;
  const v = $('#sp').value.trim().toLowerCase(); if (!v) return;
  lock = true; const key = st[slot].q[0][0], x = map.get(key), ok = v === x.w.toLowerCase();
  $('#sp').disabled = true; $('#f button').hidden = true; mark(ok); feedback(ok, x, key);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'find') { find = t.value; $('#list').innerHTML = listHtml(); }
  if (t.id === 'filt') { filt = t.value; $('#list').innerHTML = listHtml(); }
  if (t.id === 'voice') { st.voice = t.value; save(); act.tryVoice(); }
  if (t.id === 'wd') { st.wday = +t.value; save(); }
  if (t.id === 'memo') { const k = st[slot].news[st[slot].at], v = t.value.trim(); if (v) st.memo[k] = v; else delete st.memo[k]; save(); }
  if (t.id === 'tm' && t.value) { st.time = t.value; save(); $('#al').href = alarmUrl(); }
  if (t.id === 'dn') { st.draft.name = t.value; save(); }
  if (t.id === 'dt') { st.draft.text = t.value; save(); count(); }
});
setInterval(() => { if (tab === 'home' && !st.talk[today()] && $('#app h2') && isTime() && !/시간이에요/.test($('#app h2').textContent)) draw(); }, 30000);
let day = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && day !== today()) { day = today(); if (tab === 'home') draw(); } });
save(); draw();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) { try { navigator.serviceWorker.register('sw.js').catch(() => { }); } catch { } }
try { navigator.storage?.persist?.().catch(() => { }); } catch { }
}
