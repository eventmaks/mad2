'use strict';
{
  const select = (query, root = document) => root.querySelector(query);
  const all = (query, root = document) => [...root.querySelectorAll(query)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${name}"/></svg>`;

  // Имя на первом экране: каждая буква отдельно, появляется из размытия
  const letters = all('#name path');
  select('#home h1').innerHTML = `<svg viewBox="0 0 698 100" aria-hidden="true">${letters.map((letter, i) =>
    `<g style="--i:${i}"><path d="${letter.getAttribute('d')}"/></g>`).join('')}</svg>`;

  all('.social').forEach(box => {
    box.innerHTML = contacts.map(({ icon: name, name: label, href }) =>
      `<a href="${href}" aria-label="${label}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${icon(name)}</a>`).join('');
  });

  // Меню на телефоне
  const burger = select('.burger'), menu = select('#menu');
  const toggle = open => {
    burger.setAttribute('aria-expanded', open);
    select('span', burger).textContent = open ? 'Закрыть' : 'Меню';
    menu.inert = !open;
    document.documentElement.classList.toggle('open', open);
  };
  burger.addEventListener('click', () => toggle(menu.inert));
  menu.addEventListener('click', event => { if (event.target.closest('a')) toggle(false); });
  addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.inert) { toggle(false); burger.focus(); } });
  matchMedia('(min-width: 1000px)').addEventListener('change', () => toggle(false));

  // «Подробнее» в разделе «Обо мне»
  const more = select('.more'), story = select('#story');
  more.addEventListener('click', () => {
    const open = story.inert;
    story.inert = !open;
    story.classList.toggle('open', open);
    more.setAttribute('aria-expanded', open);
    select('span', more).textContent = open ? 'Свернуть' : 'Подробнее';
  });

  // Цифра набегает от нуля, когда до неё долистали
  const count = box => {
    const full = box.textContent, goal = parseInt(full), start = performance.now();
    const step = now => {
      const t = Math.min(1, (now - start) / 1100);
      box.textContent = t < 1 ? Math.round(goal * (1 - (1 - t) ** 3)) : full;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // Появление блоков и движение при прокрутке
  const eye = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('seen');
    eye.unobserve(entry.target);
    if (entry.target.matches('#numbers li') && !calm.matches) count(select('b', entry.target));
  }), { rootMargin: '0px 0px -8% 0px' });
  all('main h2, #numbers li').forEach(item => { item.classList.add('rise'); eye.observe(item); });

  const home = select('#home'), header = select('header');
  let queued = false;
  const move = () => {
    queued = false;
    const tall = innerHeight;
    header.classList.toggle('solid', scrollY > tall * .6);
    if (calm.matches) return;
    if (scrollY < home.offsetHeight) home.style.setProperty('--go', Math.min(1, scrollY / (home.offsetHeight - tall || 1)).toFixed(3));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(move); } }, { passive: true });
  move();

  // Какой раздел сейчас открыт
  const links = all('header nav a');
  const where = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) links.forEach(link => link.hash === '#' + entry.target.id ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current'));
  }), { rootMargin: '-45% 0px -50% 0px' });
  all('main > section, footer').forEach(section => where.observe(section));
}
