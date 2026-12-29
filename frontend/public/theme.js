// Runs before the page is drawn, so a dark page never flashes white.
(function () {
  try {
    var saved = localStorage.getItem('docshare.theme-preference');
    var isDark =
      saved === 'dark' ||
      (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  } catch (e) {}
})();
