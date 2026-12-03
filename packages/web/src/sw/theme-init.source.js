/* Synchronous theme bootstrap (S11, S33): sets data-theme and data-black before first paint to prevent white flash. */
(function () {
  try {
    var root = document.documentElement;
    var theme = localStorage.getItem('wandelgang_theme');
    var black = localStorage.getItem('wandelgang_pure_black');
    if (theme === 'light' || theme === 'dark') {
      root.setAttribute('data-theme', theme);
    } else {
      root.removeAttribute('data-theme');
    }
    if (black === '1') {
      root.setAttribute('data-black', '');
    } else {
      root.removeAttribute('data-black');
    }
  } catch (_) {
    // Storage unavailable in restricted browsing context; fall back to system color scheme.
  }
})();
