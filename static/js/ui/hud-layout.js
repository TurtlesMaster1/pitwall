import { toast } from "./components.js";

// Layout preferences belong to this browser. Leave untouched panels on the
// broadcast's responsive defaults, including when the viewport changes.
const KEY = "pw.hudLayout.v1";
const panels = {
  tower: { name: "Standings", x: 0, y: 0, width: [256, 480, 272], height: true },
  card: { name: "Car", x: 100, y: 100, width: [340, 580, 380], height: true },
  battle: { name: "Battle", x: 50, y: 100, width: [420, 780, 600], bottom: 80 },
  top: { name: "Race alerts", x: 50, y: 0 },
  cam: { name: "Camera controls", x: 0, y: 100 },
};
const tabs = { standings: "Standings", car: "Car", grid: "Grid", rc: "Race control" };
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

function fields(id) {
  const p = panels[id];
  if (!p) return [
    ["width", "Width", 30, 100, 100],
    ["height", "Height", 30, 90, 75],
  ];
  return [
    ["scale", "Scale", 75, p === panels.cam ? 110 : 130, 100],
    ...(p.width ? [["width", "Width", ...p.width, "px"]] : []),
    ...(p.height ? [["height", "Height", 20, 100, 100]] : []),
    ["x", "Horizontal", 0, 100, p.x],
    ["y", "Vertical", 0, 100, p.y],
  ];
}

// The two layouts keep independent sizes, even for the car panel.
function load() {
  const result = { desktop: {}, mobile: {} };
  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    for (const [mode, items] of [["desktop", panels], ["mobile", tabs]]) {
      for (const id of Object.keys(items)) {
        for (const [key, , min, max] of fields(mode === "desktop" ? id : null)) {
          const n = stored?.[mode]?.[id]?.[key];
          if (Number.isFinite(n)) (result[mode][id] ??= {})[key] = clamp(n, min, max);
        }
      }
    }
  } catch { /* Storage may be unavailable. */ }
  return result;
}

export function hudLayout(root, mobile, showSheet) {
  const button = root.querySelector("[data-layout]");
  const sheet = root.querySelector(".bc__sheet");
  const nodes = Object.fromEntries(Object.keys(panels).map(id => [id, root.querySelector(".bc__" + id)]));
  const editor = document.createElement("section");
  editor.className = "hud-editor glass";
  editor.setAttribute("role", "dialog");
  editor.setAttribute("aria-label", "HUD layout");
  editor.hidden = true;
  editor.innerHTML = `
    <div class="hud-editor__head"><b>HUD layout</b><button class="btn btn--ghost btn--sm" data-reset>Reset all</button></div>
    <select class="input" aria-label="Panel"></select>
    <div class="hud-editor__fields"></div>
    <p class="muted"></p>
    <div class="hud-editor__actions">
      <button class="btn btn--sm btn--ghost" data-default>Reset panel</button>
      <button class="btn btn--sm" data-cancel>Cancel</button>
      <button class="btn btn--sm btn--primary" data-save>Save</button>
    </div>`;
  root.append(editor);
  const picker = editor.querySelector("select");
  const controls = editor.querySelector(".hud-editor__fields");
  const hint = editor.querySelector("p");
  let saved = load(), draft = null, tab = "standings", previousSheet, drag;
  const mode = () => mobile.matches ? "mobile" : "desktop";
  const selected = () => picker.value;
  const active = () => (draft || saved)[mode()];

  function applySheet() {
    const p = (draft || saved).mobile[tab];
    sheet.style.setProperty("--hud-sheet-width", p?.width ? p.width + "%" : "");
    sheet.style.setProperty("--hud-sheet-height", p?.height ? p.height + "dvh" : "");
    sheet.classList.toggle("hud-width", !!p?.width);
    sheet.classList.toggle("hud-height", !!p?.height);
  }

  function apply() {
    for (const [id, node] of Object.entries(nodes)) {
      const p = (draft || saved).desktop[id];
      node.classList.toggle("hud-custom", !!p);
      node.classList.toggle("hud-selected", !!draft && !mobile.matches && id === selected());
      const set = (key, value) => node.style.setProperty("--hud-" + key, value);
      set("zoom", (p?.scale ?? 100) / 100);
      set("bottom", (panels[id].bottom ?? 28) + "px");
      set("width", p?.width ? p.width + "px" : "");
      set("height", p?.height ? p.height / 100 : "");
      set("x", (p?.x ?? panels[id].x) / 100);
      set("y", (p?.y ?? panels[id].y) / 100);
    }
    applySheet();
  }

  function update(input) {
    const n = input.valueAsNumber;
    input.style.setProperty("--fill", (n - input.min) / Math.max(1, input.max - input.min) * 100 + "%");
    input.nextElementSibling.textContent = n + input.dataset.unit;
    input.setAttribute("aria-valuetext", n + input.dataset.unit);
  }

  function choose(id, preview = true) {
    picker.value = id;
    if (mobile.matches && preview) showSheet(true, id);
    apply();
    const node = nodes[id];
    const options = fields(mobile.matches ? null : id);
    controls.innerHTML = options.map(([key, label, min, max, initial, unit = "%"]) => {
      if (mobile.matches && key === "width") {
        min = clamp(Math.ceil(310 / innerWidth * 100), min, 100);
        initial = Math.round(100 * sheet.offsetWidth / innerWidth);
      }
      if (mobile.matches && key === "height") {
        min = Math.max(min, Math.ceil(150 / innerHeight * 100));
        max = clamp(Math.floor(100 * (innerHeight - editor.offsetTop) / innerHeight), min, max);
        initial = Math.round(100 * sheet.offsetHeight / innerHeight);
      }
      if (!mobile.matches && key === "width" && node.offsetWidth && !node.classList.contains("tower--collapsed"))
        initial = node.offsetWidth;
      if (!mobile.matches && key === "height" && node.offsetHeight)
        initial = Math.round(100 * node.getBoundingClientRect().height / Math.max(1, innerHeight - 100));
      const value = active()[id]?.[key] ?? initial;
      return `<label class="slider"><span>${label}</span><input type="range" name="${key}" aria-label="${label}"
        min="${min}" max="${max}" value="${value}" data-unit="${unit}"><b></b></label>`;
    }).join("");
    controls.querySelectorAll("input").forEach(update);
    hint.textContent = mobile.matches ? "Sizes apply to this tab when expanded." :
      node.classList.contains("tower--collapsed") ? "Width applies when standings are expanded." :
      node.offsetHeight ? "Drag a panel to move it, or use the sliders." : "This panel appears when race data is available.";
  }

  function open() {
    if (draft) return;
    draft = JSON.parse(JSON.stringify(saved));
    previousSheet = { tab, open: sheet.classList.contains("is-open"), mobile: mobile.matches };
    const items = mobile.matches ? Object.entries(tabs).filter(([id]) => !sheet.querySelector(`[data-tab="${id}"]`).hidden)
      : Object.entries(panels).map(([id, p]) => [id, p.name]);
    picker.replaceChildren(...items.map(([id, name]) => new Option(name, id)));
    root.classList.add("hud-editing");
    editor.hidden = false;
    button.setAttribute("aria-expanded", "true");
    choose(mobile.matches ? tab : "tower");
    picker.focus();
  }

  function close() {
    if (!draft) return;
    drag = draft = null;
    root.classList.remove("hud-editing");
    editor.hidden = true;
    button.setAttribute("aria-expanded", "false");
    apply();
    if (previousSheet.mobile) showSheet(previousSheet.open, previousSheet.tab);
    (mobile.matches ? root.querySelector("[data-view]") : button).focus();
  }

  controls.addEventListener("input", e => {
    const input = e.target;
    (active()[selected()] ??= {})[input.name] = input.valueAsNumber;
    update(input);
    apply();
  });
  picker.onchange = () => choose(selected());
  editor.querySelector("[data-default]").onclick = () => { delete active()[selected()]; choose(selected()); };
  editor.querySelector("[data-reset]").onclick = () => { draft[mode()] = {}; choose(selected()); };
  editor.querySelector("[data-cancel]").onclick = close;
  editor.querySelector("[data-save]").onclick = () => {
    saved = draft;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); }
    catch { toast("Storage unavailable. Changes only last for this visit.", true); }
    close();
  };

  // Store positions as fractions of the available travel, so a panel at the
  // right or bottom stays there after resizing, even when its contents change.
  function start(e) {
    if (!draft || mobile.matches || !e.isPrimary || e.button !== 0) return;
    const id = Object.keys(nodes).find(key => nodes[key].contains(e.target));
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    choose(id);
    drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, rect: nodes[id].getBoundingClientRect() };
    root.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const { rect, id } = drag;
    const p = active()[id] ??= {};
    p.x = clamp(Math.round(100 * (rect.left + e.clientX - drag.x - 24) / Math.max(1, innerWidth - 48 - rect.width)), 0, 100);
    const travel = innerHeight - 72 - (panels[id].bottom ?? 28) - rect.height;
    p.y = clamp(Math.round(100 * (rect.top + e.clientY - drag.y - 72) / Math.max(1, travel)), 0, 100);
    for (const axis of ["x", "y"]) {
      const input = controls.querySelector(`[name="${axis}"]`);
      input.value = p[axis];
      update(input);
    }
    apply();
  }
  root.addEventListener("pointerdown", start, true);
  root.addEventListener("pointermove", move);
  root.addEventListener("lostpointercapture", e => { if (drag?.pointer === e.pointerId) drag = null; });
  mobile.addEventListener("change", close);
  apply();
  return {
    open, cancel: close, editing: () => !!draft,
    setTab(id) {
      if (tab === id) return;
      tab = id;
      applySheet();
      if (draft && mobile.matches && selected() !== id) choose(id, false);
    },
    dispose() { mobile.removeEventListener("change", close); editor.remove(); },
  };
}
