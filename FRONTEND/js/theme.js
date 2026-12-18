/* ========================================================================= */
/* KM100 THEME MANAGER — Light / Dark                                        */
/* Keys: localStorage 'km100_theme' = 'light' | 'dark'                       */
/* First visit follows prefers-color-scheme.                                 */
/* Also owns the persistent Dark Mode ambient layer (stars, moon, rocket).   */
/* ========================================================================= */
(function () {
  'use strict';

  var KEY = 'km100_theme';
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function readSaved() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : null;
    } catch (e) {
      return null;
    }
  }

  function systemTheme() {
    return media && media.matches ? 'dark' : 'light';
  }

  function current() {
    return readSaved() || systemTheme();
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* --------------------------------------------------------------------- */
  /* PERSISTENT DARK MODE AMBIENT LAYER                                    */
  /* One fixed layer at body level. CSS shows it only under                */
  /* html[data-theme="dark"]; animations pause in Light Mode.              */
  /* --------------------------------------------------------------------- */
  var STAR_COUNT = 24;
  var MOON_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M43.5 7.2A25 25 0 1 0 56.8 43 20.5 20.5 0 0 1 43.5 7.2z"/></svg>';
  var ROCKET_SVG =
    '<svg viewBox="0 0 64 64" aria-hidden="true">' +
    '<path class="km-rocket-flame" d="M16 40c-5 3-8 7-9 13 6-1 10-4 13-9z" fill="#F97316"/>' +
    '<path class="km-rocket-flame-core" d="M18 40c-2.5 2-4 4.5-4.8 7.5 3-0.8 5.4-2.6 7.2-5.3z" fill="#FDBA74"/>' +
    '<path d="M19 38c7-11 18-19 33-23-4 15-12 26-23 33l-4-4-6-6z" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M17 35l-8 3 5-10z" fill="#F97316"/>' +
    '<path d="M31 49l-3 8 10-5z" fill="#F97316"/>' +
    '<circle cx="39.5" cy="24.5" r="4" fill="#0F766E" stroke="#F8FAFC" stroke-width="1.5"/>' +
    '</svg>';

  function buildAmbient() {
    if (document.querySelector('.km-sky-fx')) return;
    if (!document.body) return;

    var layer = document.createElement('div');
    layer.className = 'km-sky-fx';
    layer.setAttribute('aria-hidden', 'true');

    var moon = document.createElement('span');
    moon.className = 'km-sky-moon';
    moon.innerHTML = MOON_SVG;
    layer.appendChild(moon);

    var colors = ['#F8FAFC', '#F8FAFC', '#FDBA74', '#5EEAD4', '#CBD5E1'];
    for (var i = 0; i < STAR_COUNT; i++) {
      var star = document.createElement('span');
      var streak = i % 7 === 0;
      star.className = 'km-sky-star' + (streak ? ' is-streak' : '');
      var size = 2 + Math.round(Math.random() * 2);
      star.style.setProperty('--km-star-x', (Math.random() * 97).toFixed(2) + '%');
      star.style.setProperty('--km-star-y', (Math.random() * 92).toFixed(2) + '%');
      star.style.setProperty('--km-star-size', (streak ? 2 : size) + 'px');
      star.style.setProperty('--km-star-len', (10 + Math.round(Math.random() * 8)) + 'px');
      star.style.setProperty('--km-star-color', colors[i % colors.length]);
      star.style.setProperty('--km-star-dur', (2600 + Math.round(Math.random() * 4200)) + 'ms');
      star.style.setProperty('--km-star-delay', '-' + Math.round(Math.random() * 5000) + 'ms');
      star.style.setProperty('--km-star-drift-x', (Math.round(Math.random() * 18) - 9) + 'px');
      star.style.setProperty('--km-star-drift-y', (8 + Math.round(Math.random() * 18)) + 'px');
      star.style.setProperty('--km-star-min', (0.18 + Math.random() * 0.22).toFixed(2));
      star.style.setProperty('--km-star-rot', streak ? '28deg' : Math.round(Math.random() * 50) + 'deg');
      layer.appendChild(star);
    }

    ['a', 'b', 'c', 'd'].forEach(function (name) {
      var rocket = document.createElement('span');
      rocket.className = 'km-sky-rocket km-rocket-' + name;
      rocket.innerHTML = ROCKET_SVG;
      layer.appendChild(rocket);
    });

    document.body.appendChild(layer);
  }

  function apply(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', t);
    root.classList.toggle('dark', t === 'dark');
    root.classList.toggle('dark-theme', t === 'dark');
    root.classList.toggle('light-theme', t === 'light');
    if (document.body) {
      document.body.classList.toggle('dark-theme', t === 'dark');
      document.body.classList.toggle('light-theme', t === 'light');
    }
    root.style.colorScheme = t;
    if (t === 'dark') buildAmbient();
    syncToggles(t);
    return t;
  }

  function syncToggles(t) {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var dark = t === 'dark';
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
      b.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
  }

  function set(theme, persist) {
    var t = theme === 'dark' ? 'dark' : 'light';
    if (persist !== false) {
      try { localStorage.setItem(KEY, t); } catch (e) { }
    }
    apply(t);
    try {
      document.dispatchEvent(new CustomEvent('km100:theme', { detail: { theme: t } }));
    } catch (e) { }
    return t;
  }

  function toggle() {
    return set(current() === 'dark' ? 'light' : 'dark', true);
  }

  function sync() {
    return apply(current());
  }

  window.KMTheme = {
    key: KEY,
    get: current,
    set: set,
    toggle: toggle,
    apply: apply,
    sync: sync
  };

  /* First paint: apply stored/system theme and build ambient layer if dark. */
  apply(current());

  /* Toggle clicks (works for static HTML and React-rendered buttons). */
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-theme-toggle]') : null;
    if (!target) return;
    e.preventDefault();
    toggle();
  });

  /* If the user has no saved choice, follow live system changes. */
  if (media) {
    var onSystemChange = function () {
      if (!readSaved()) apply(systemTheme());
    };
    if (media.addEventListener) media.addEventListener('change', onSystemChange);
    else if (media.addListener) media.addListener(onSystemChange);
  }

  /* Keep other open tabs in sync. */
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) apply(current());
  });

  /* Body may not exist yet when loaded in <head>. */
  if (!document.body && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', function () {
      if (current() === 'dark') buildAmbient();
      syncToggles(current());
    });
  }
})();
