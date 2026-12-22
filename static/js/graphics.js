// Manual graphics overrides, independent of the Auto/High/Low stream-quality pick (js/quality.js): a quality preset
// (Potato through Broadcast), and on top of it shadows, ambient occlusion and bloom can each be turned off and the render
// resolution scaled, regardless of what quality tier is active. js/three/view3d.js folds these into its existing
// quality governor; js/ui/gfxpanel.js is the only way to reach them (the settings button next to the camera bar).
import { local } from "./store.js";

const KEY = "pw_gfx";
// The quality slider's stops, lightest to heaviest. Picking one sets the panel's resolution and switches; shadowRes
// (the sun's shadow map) and smaa (antialiasing) come only from the preset. Medium is the site's standard look.
// Photo, Hyper and Broadcast build different scenes, so switching between them reloads the 3D view.
export const PRESETS = [
  { key: "potato", name: "Potato", resolution: 0.6, shadows: false, ao: false, bloom: false, shadowRes: 1024, smaa: false },
  { key: "low", name: "Low", resolution: 0.8, shadows: true, ao: false, bloom: true, shadowRes: 1024, smaa: true },
  { key: "medium", name: "Medium", resolution: 1, shadows: true, ao: true, bloom: true, shadowRes: 2048, smaa: true },
  { key: "high", name: "High", resolution: 1.25, shadows: true, ao: true, bloom: true, shadowRes: 4096, smaa: true },
  { key: "ultra", name: "Ultra", resolution: 1.5, shadows: true, ao: true, bloom: true, shadowRes: 8192, smaa: true },
  { key: "photo", name: "Photo", resolution: 1, shadows: true, ao: true, bloom: true, shadowRes: 4096, smaa: true, photo: true },
  // Match Ultra's render and shadow resolution while keeping Hyper's photo scene and effects.
  { key: "hyper", name: "Hyper", resolution: 1.5, shadows: true, ao: true, bloom: true, shadowRes: 8192, smaa: true, photo: true },
  // Night racing uses local floodlights and contact patches instead of sun shadows.
  { key: "broadcast", name: "Broadcast", resolution: 1, shadows: false, ao: true, bloom: true, shadowRes: 2048, smaa: false, photo: true },
];
// Fit UHD within the device limits without stretching the circuit on phones
// or ultrawide displays. The stage is measured in CSS pixels, independent of DPR.
export function uhdSize(width, height, limit = 3840) {
  const landscape = width >= height;
  const scale = Math.min((landscape ? 3840 : 2160) / width,
    (landscape ? 2160 : 3840) / height, limit / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
const DEFAULTS = { broadcastDay: false, broadcastWeather: "rain", uhd: false, preset: "medium", shadows: true, ao: true, bloom: true, resolution: 1 };

export const prefs = (() => {
  try {
    const saved = JSON.parse(local.get(KEY) || "{}");
    // Before separate weather controls, unchecking rain followed the server.
    if (!["race", "clear", "rain"].includes(saved.broadcastWeather))
      saved.broadcastWeather = saved.broadcastRain === false ? "race" : "rain";
    saved.broadcastDay = saved.broadcastDay === true;
    if (saved.preset === "broadcast" && typeof saved.shadows !== "boolean") saved.shadows = saved.broadcastDay;
    delete saved.broadcastRain;
    return { ...DEFAULTS, ...saved };
  } catch { return { ...DEFAULTS }; }
})();
if (!PRESETS.some((p) => p.key === prefs.preset)) prefs.preset = DEFAULTS.preset;

/** The active preset's full settings. */
function defaultsFor(p) {
  return p.key === "broadcast" && prefs.broadcastDay ? { ...p, shadows: true } : p;
}
export const preset = () => defaultsFor(PRESETS.find(p => p.key === prefs.preset));
export function sceneMode(query) {
  if (query.has("photo")) return query.get("photo") === "1" ? "photo" : "standard";
  const p = preset();
  return p.photo ? p.key : "standard";
}
/** Whether any switch or the resolution differs from what the active preset set. */
export const customised = () => { const p = preset(); return prefs.uhd || ["resolution", "shadows", "ao", "bloom"].some((k) => prefs[k] !== p[k]); };

const watchers = new Set();
/** Call fn whenever a graphics setting changes. -> unsubscribe */
export function onGraphics(fn) { watchers.add(fn); return () => watchers.delete(fn); }
const notify = () => watchers.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
const save = () => {
  // After a manual choice the quality slider may reload the scene. Let
  // that choice take precedence over the initial demo on the next load.
  if (demo && globalThis.history) {
    const url = new URL(location.href);
    if (lighting === "pit") url.searchParams.set("pitReplay","1");
    url.searchParams.delete("broadcast");
    history.replaceState(history.state, "", url);
    demo = false;
  }
  local.set(KEY, JSON.stringify(prefs));
};

// These links never overwrite a visitor's saved graphics settings.
const query = new URLSearchParams(globalThis.location?.search);
const lighting = query.get("broadcast");
const game = lighting === "live" || lighting === "pit";
let demo = !query.has("photo") && (game || (query.has("fixtures") && ["day","night"].includes(lighting)));
if (demo) {
  const day = game ? query.get("lighting") === "day" : lighting === "day";
  Object.assign(prefs, DEFAULTS, { preset:"broadcast", broadcastDay:day,
    broadcastWeather: game ? "race" : day ? "clear" : "rain", shadows:day });
}

// Upgrade the untouched Hyper defaults saved by earlier versions without
// overwriting users who changed a graphics setting themselves.
if (prefs.preset === "hyper" && prefs.resolution === 1.2 && prefs.shadows && prefs.ao && prefs.bloom) {
  prefs.resolution = preset().resolution;
  save();
}

export function setGraphicsPref(k, v) {
  if (k === "broadcastDay" && prefs.preset === "broadcast" && v !== prefs.broadcastDay) {
    // Remember a shadow override separately for each lighting rig.
    prefs[prefs.broadcastDay ? "dayShadows" : "nightShadows"] = prefs.shadows;
    prefs.shadows = (v ? prefs.dayShadows : prefs.nightShadows) ?? v;
  }
  prefs[k] = v;
  save();
  notify();
}
/** Move the quality slider: the preset's resolution and switches replace any manual ones. */
export function setPreset(key) {
  const p = PRESETS.find((x) => x.key === key);
  if (!p) return;
  Object.assign(prefs, { uhd: false, preset: p.key, resolution: p.resolution, shadows: defaultsFor(p).shadows, ao: p.ao, bloom: p.bloom });
  save();
  notify();
}
export function resetGraphics() {
  delete prefs.dayShadows; delete prefs.nightShadows;
  Object.assign(prefs, DEFAULTS);
  local.set(KEY, null);
  notify();
}
