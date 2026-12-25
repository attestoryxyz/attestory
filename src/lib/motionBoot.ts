/* Kept outside any "use client" module: a constant exported from a client module is not readable in a server layout. */
export const THEME_KEY = "at1:theme";
/**
 * Runs before first paint: sets the theme (saved choice, else the system's), and turns motion on unless reduced motion is asked
 * for or the tab is hidden. A fallback reveals everything after 1.2 s, so nothing stays hidden if the app never boots.
 */
export const MOTION_BOOT =
  `(function(){var d=document.documentElement;try{var t=localStorage.getItem('${THEME_KEY}');d.dataset.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){d.dataset.theme='light'}try{if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.visibilityState==='hidden')return;d.classList.add('js');setTimeout(function(){if(window.__atMotion)return;document.querySelectorAll('[data-reveal],.chart').forEach(function(e){e.classList.add('on')})},1200)}catch(e){}})();`;
