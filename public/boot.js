// If the game did not start (a dropped connection, or a visit in the middle of an update), load the page again, three times at most.
addEventListener('load', () => {
  let n = 0;
  try {
    n = Number(sessionStorage.getItem('boot')) || 0;
  } catch {
    return; // nowhere to count, so do not risk a loop
  }
  if (n >= 3) return;
  setTimeout(
    () => {
      if (document.documentElement.dataset.ready) return sessionStorage.removeItem('boot');
      sessionStorage.setItem('boot', n + 1);
      location.reload();
    },
    2000 + n * 4000,
  );
});
