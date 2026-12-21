const player = document.querySelector("audio");
const caption = document.querySelector("output");
const tracks = [...document.querySelectorAll("[data-src]")];
let current;

function select(index, play) {
  const track = tracks[index];
  if (current !== index) {
    if (current !== undefined) {
      tracks[current].removeAttribute("aria-current");
      tracks[current].querySelector("span").textContent = "▶ " + String(current + 1).padStart(2, "0");
    }
    current = index;
    track.setAttribute("aria-current", "true");
    player.src = track.dataset.src;
    caption.textContent = track.textContent.slice(2);
  }
  if (play) player.play().catch(error => {
    if (error.name !== "AbortError") caption.textContent = error.message;
  });
}

function followLink() {
  const index = tracks.findIndex(track => "#" + track.parentElement.id === location.hash);
  select(Math.max(0, index), false);
}

tracks.forEach((track, index) => track.addEventListener("click", () => {
  if (current === index && !player.paused) player.pause();
  else select(index, true);
}));
player.addEventListener("ended", () => {
  if (current + 1 < tracks.length) select(current + 1, true);
});
player.addEventListener("play", () => tracks[current].querySelector("span").textContent = "Ⅱ " + String(current + 1).padStart(2, "0"));
player.addEventListener("pause", () => tracks.forEach((track, i) => {
  track.querySelector("span").textContent = "▶ " + String(i + 1).padStart(2, "0");
}));
window.addEventListener("hashchange", followLink);
followLink();
