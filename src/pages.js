/*
  The phone's own Back button does what the Back button on the screen does: it closes the
  question or the bill, then the item, and only then leaves the app. Each open page is one
  step in the browser's history. The camera keeps its own step (state.cam, in camera.js).
*/
const pages = []; // { open(), close() }, the ones underneath first
let cameraOpen = () => false, going = false, timer = 0;

export const addPage = (open, close) => pages.push({ open, close });
const depth = () => (history.state || {}).d || 0;
const openPages = () => pages.filter(p => p.open());

// Call after anything opens or closes. Waits a moment, so close-then-open counts as one step.
export function syncPages() { clearTimeout(timer); timer = setTimeout(sync, 0); }
function sync() {
  timer = 0;
  if (going || cameraOpen()) return;
  if ((history.state || {}).cam) { going = true; setTimeout(() => (going = false), 600); return; } // the camera is stepping back right now
  const want = openPages().length, have = depth();
  if (want < have) { going = true; history.go(want - have); setTimeout(() => (going = false), 600); }
  for (let d = have + 1; d <= want; d++) history.pushState({ d }, "");
}

export function startPages(isCameraOpen) {
  cameraOpen = isCameraOpen;
  try { history.scrollRestoration = "manual"; } catch (e) {} // home goes back to where she was itself
  addEventListener("popstate", () => {
    if (going || timer) { going = false; syncPages(); return; } // our own step (or the camera's), not hers
    if (cameraOpen()) return;
    while (openPages().length > depth()) openPages().pop().close();
  });
  syncPages();
}
