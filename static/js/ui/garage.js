// The film and WebGL are enhancements. Neither gates the starter script.
import { act } from "../track.js";

export function garage(form, skipIntro = false, color) {
  const intro = form.querySelector("[data-demo]");
  const settings = form.querySelector("[data-garage]");
  const video = intro.querySelector("video");
  const stage = settings.querySelector(".wind");
  const canvas = stage.querySelector("canvas");
  const label = stage.querySelector("[data-status]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const life = new AbortController();
  const { signal } = life;
  const setup = () => form.elements.setup.value;
  let timer, preview, opened = false;

  function fallback() {
    if (signal.aborted) return;
    stage.classList.remove("ready");
    label.textContent = "Race preview";
    act("first_garage_fallback");
  }
  async function show(reason) {
    if (opened || signal.aborted) return;
    opened = true;
    clearTimeout(timer);
    video.pause();
    intro.hidden = true;
    settings.hidden = false;
    if (reason) act(reason);
    act("first_garage_open");
    form.querySelector("input:checked").focus({ preventScroll: true });
    try {
      const module = await import("../three/tunnel.js");
      if (signal.aborted) return;
      preview = await module.tunnel(canvas, signal, motion, setup, color);
      if (signal.aborted) return;
      stage.classList.add("ready");
      label.textContent = "Drag to rotate · 360°";
      canvas.addEventListener("webglcontextlost", fallback, { signal });
      canvas.addEventListener("pointerdown", () => act("first_garage_orbit"), { signal, once: true });
      form.addEventListener("change", () => preview.update(), { signal });
    } catch { fallback(); }
  }
  intro.querySelector("[data-skip]").onclick = () => show("first_demo_skip");
  video.onended = () => show("first_demo_complete");
  video.onerror = () => show();
  video.onplaying = () => { video.onplaying = null; act("first_demo_play"); };
  if (skipIntro || motion || navigator.connection?.saveData) show();
  else {
    intro.querySelector("[data-skip]").focus();
    timer = setTimeout(() => show(), 8500);
    video.src = "/assets/first-lap.mp4";
    video.play().catch(() => show());
  }
  return () => {
    life.abort();
    clearTimeout(timer);
    video.pause();
    video.removeAttribute("src");
    video.load();
    preview?.dispose();
  };
}
