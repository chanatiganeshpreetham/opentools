// Applies the saved theme before first paint (no inline script: the CSP allows only same-origin scripts).
;(function () {
  try {
    var t = localStorage.getItem('opentools.theme')
    var dark =
      t === 'dark' ||
      (t !== 'light' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)
    if (dark) document.documentElement.classList.add('dark')
  } catch {
    /* ignore */
  }
})()
