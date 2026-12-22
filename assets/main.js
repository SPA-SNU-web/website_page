// Home: the live street. It leans towards the pointer; a click or tap drops an obstacle.
{
  const cv = document.getElementById('scene'), hero = document.getElementById('hero'), pause = document.getElementById('pause');
  const S = cv && window.StreetScene && StreetScene.create(cv, { small: innerWidth < 700 });
  if (S) {                                            // no WebGL2: the still image stays
    let paused = matchMedia('(prefers-reduced-motion: reduce)').matches, seen = true;
    const run = () => (!paused && seen && !document.hidden ? S.play() : S.stop());
    const label = () => { pause.classList.toggle('off', paused); pause.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation'); };
    const at = (e) => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2]; };
    hero.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') hero.classList.toggle('aim', S.point(...at(e))); });
    hero.addEventListener('pointerleave', () => S.leave());
    hero.addEventListener('click', (e) => { if (!e.target.closest('a,button') && !paused) S.drop(...at(e)); });
    pause.addEventListener('click', () => { paused = !paused; label(); run(); });
    const vis = new IntersectionObserver((e) => { seen = e[0].isIntersecting; run(); }); vis.observe(hero);
    document.addEventListener('visibilitychange', run);
    addEventListener('resize', () => { if (!S.playing) S.draw(); });
    S.draw(); cv.classList.add('on'); pause.hidden = false; label(); run();
  }
}

// Publications: search, type filter, and the folded group of older papers
{
  const box = document.getElementById('pubs');
  if (box) {
    const q = document.getElementById('q'), count = document.getElementById('count'), none = document.getElementById('none'), old = document.getElementById('older'), oldCount = document.getElementById('oldcount');
    const rows = [...box.querySelectorAll('.paper')].map((el) => ({ el, type: el.dataset.type, old: !!old && old.contains(el), text: (el.textContent + ' ' + el.closest('.year').querySelector('h2').textContent).toLowerCase().replace(/\s+/g, ' ') }));
    const years = [...box.querySelectorAll('.year')], btns = [...document.querySelectorAll('.filter [data-type]')], say = (n) => (n === 1 ? '1 paper' : n + ' papers');
    let type = '', chosen = false;                    // chosen: did the reader unfold the older papers
    const apply = () => {
      const w = q.value.toLowerCase().split(/\s+/).filter(Boolean), active = !!type || w.length > 0; let n = 0, m = 0;
      for (const r of rows) { const ok = (!type || r.type === type) && w.every((x) => r.text.includes(x)); r.el.hidden = !ok; if (ok) { n++; if (r.old) m++; } }
      years.forEach((y) => { y.hidden = !y.querySelector('.paper:not([hidden])'); });
      if (old) { old.hidden = m === 0; old.open = w.length > 0 ? m > 0 : chosen; oldCount.textContent = say(m); }
      count.textContent = say(n); none.hidden = n > 0 || !active;
    };
    if (old) old.querySelector('summary').addEventListener('click', () => { if (!q.value.trim()) chosen = !old.open; });
    q.addEventListener('input', apply);
    btns.forEach((b) => b.addEventListener('click', () => { type = b.dataset.type; btns.forEach((x) => x.setAttribute('aria-pressed', x === b)); apply(); }));
  }
}
