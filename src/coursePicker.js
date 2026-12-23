// 시작 화면의 코스 고르기: 지금 코스를 보여 주는 버튼과, 사진 카드가 놓인 창
const $ = (id) => document.getElementById(id);
const thumb = (id) => `./assets/courses/${id}.jpg`;

// 저장된 최고 기록 → "★★ 1:02.35" (없으면 빈칸)
function bestText(raw) {
  try {
    const b = JSON.parse(raw);
    if (!b || !Number.isFinite(b.time)) return '';
    const cs = Math.round(b.time * 100); // 1/100초로 먼저 맞춰야 59.999초가 0:60.00으로 보이지 않는다
    return `${'★'.repeat(b.stars || 0)} ${Math.floor(cs / 6000)}:${((cs % 6000) / 100).toFixed(2).padStart(5, '0')}`;
  } catch (_) {
    return '';
  }
}

export function setupCoursePicker({ courses, current, bestKeyOf, store, baseLengthM, onPick }) {
  const box = $('courses');
  const open = $('course-open');
  $('course-count').textContent = `코스 ${courses.indexOf(current) + 1} / ${courses.length}`;
  $('course-name').textContent = current.name;
  $('course-thumb').src = thumb(current.id);
  courses.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'course-card';
    b.dataset.course = c.id;
    b.classList.toggle('on', c === current);
    b.setAttribute('aria-pressed', c === current);
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.width = 320;
    img.height = 180;
    img.src = thumb(c.id);
    const text = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = `${i + 1}. ${c.name}`;
    const info = document.createElement('small');
    const km = `${((c.rules.lengthM || baseLengthM) / 1000).toFixed(1)}km`;
    const best = document.createElement('i');
    info.append(km, best);
    text.append(name, info);
    b.append(img, text);
    b.fill = () => (best.textContent = bestText(store.get(bestKeyOf(c.id))));
    b.addEventListener('click', () => (c === current ? close() : onPick(c)));
    $('course-pick').appendChild(b);
  });
  function close() {
    box.hidden = true;
    open.focus();
  }
  open.addEventListener('click', () => {
    for (const b of $('course-pick').children) b.fill(); // 방금 세운 기록도 보이게
    box.hidden = false;
    $('course-pick').querySelector('.on').focus();
  });
  $('courses-close').addEventListener('click', close);
  box.addEventListener('click', (e) => e.target === box && close());
  addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.code === 'Escape') return close();
    // 화살표로 카드 사이를 옮긴다
    const cards = [...$('course-pick').children];
    const at = cards.indexOf(document.activeElement);
    const cols = getComputedStyle($('course-pick')).gridTemplateColumns.split(' ').length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.code];
    if (!step) return;
    e.preventDefault();
    const next = cards[at + step];
    if (next) next.focus();
  });
}
