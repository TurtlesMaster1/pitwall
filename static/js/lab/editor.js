import CodeMirror from "./vendor/cm.js";
import { starterCode } from "../ui/starter.js";
import { controls, driver, settings } from "./driver.js";

const words = "state drive setup return if else def for in import math throttle brake steer target_speed line ers drs speed tyre_wear ahead curvature cars me lateral_offset mem team".split(" ");
function suggest(cm) {
  const to = cm.getCursor();
  const prefix = cm.getLine(to.line).slice(0,to.ch).match(/\w+$/)?.[0] || "";
  const list = words.filter(key=>key.startsWith(prefix) && key!==prefix);
  return {list, from: CodeMirror.Pos(to.line,to.ch-prefix.length), to};
}

export function editor(host, draft, changed, run, snapshot, python) {
  host.innerHTML = `<div class="lab-row tabs-lab"><button data-tune>Tune</button><button data-python>Python</button>
    <a href="/docs/api/v3" target="_blank" rel="noopener">API v3 ↗</a></div>
    <div class="ranges"></div>
    <div class="source"><textarea aria-label="Driver Python"></textarea>
      <div class="lab-row"><span>⌘ / Ctrl + Enter to test</span><span>Ctrl + Space to complete</span></div>
      <details open><summary>drive(state) → controls</summary>
      <p><code>state["me"]["speed"]</code> is in m/s. Each point in <code>state["ahead"]</code> has distance <code>d</code> and curvature in 1/m. Return <code>line</code> in metres left of centre and <code>target_speed</code> in m/s, or set steer, throttle and brake directly.</p></details></div>
    <div class="lab-row files"><select aria-label="Load version"><option value="">Load version…</option></select>
    <button data-save>Snapshot</button><button data-export>Save .py</button>
    <label>Open .py<input type="file" accept=".py" hidden></label></div>`;
  const $ = s => host.querySelector(s);
  const cm = CodeMirror.fromTextArea($("textarea"), {
    mode:"python", lineNumbers:true, indentUnit:4, lineWrapping:true, inputStyle:"textarea",
    screenReaderLabel:"Python driver", extraKeys:{
      "Ctrl-Space": c=>c.showHint({hint:suggest,completeSingle:false}),
      "Cmd-Enter":run, "Ctrl-Enter":run, "Cmd-S":snapshot, "Ctrl-S":snapshot,
      Tab: c=>c.somethingSelected()?c.indentSelection("add"):c.replaceSelection("    "),
    },
  });
  cm.setValue(draft.code);
  cm.on("change",()=>{draft.code=cm.getValue();changed();});
  const ranges = $(".ranges");
  function show(code) {
    draft.mode = code ? "python" : "tune";
    ranges.hidden=code;
    $(".source").hidden=!code;
    $("[data-tune]").setAttribute("aria-pressed",!code);
    $("[data-python]").setAttribute("aria-pressed",code);
    if (code) { cm.refresh(); if (!matchMedia("(pointer: coarse)").matches) cm.focus(); }
    else {
      const values=settings(draft.code);
      if (!values) {
        ranges.innerHTML = '<p>This driver has custom Python. Tune only edits the adjustable starter. Your code is unchanged.</p><button class="btn">Back to Python</button>';
        ranges.querySelector("button").onclick=()=>show(true);
      } else {
        ranges.innerHTML = controls.map(([key,title,unit,min,max,,note],i)=>`<label>${title}<output>${values[i]} ${unit}</output>
          <input aria-label="${title}" type="range" min="${min}" max="${max}" value="${values[i]}">
          <small>${note}</small><code>${key} = ${values[i]}</code></label>`).join("");
        ranges.querySelectorAll("input").forEach((input,i)=>input.oninput=()=>{
          values[i]=Number(input.value);
          const label=input.parentElement;
          label.querySelector("output").textContent=values[i]+" "+controls[i][2];
          label.querySelector("code").textContent=controls[i][0]+" = "+values[i];
          cm.setValue(driver(values));
        });
      }
    }
    changed();
  }
  $("[data-tune]").onclick=()=>show(false);
  $("[data-python]").onclick=()=>show(true);
  $("[data-save]").onclick=snapshot;
  $("[data-export]").onclick=()=>{
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([draft.code], {type:"text/plain"}));
    a.download="driver.py"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  function replace(src) {
    if (src===draft.code) return;
    if (!confirm("Save a snapshot and replace the working copy? Your race entry will stay unchanged.")) return;
    snapshot();
    cm.setValue(src);
    show(!settings(src));
  }
  $("input[type=file]").onchange=async e=>{
    const file=e.target.files[0];
    e.target.value="";
    if (file && file.size<=200000) replace(await file.text());
    else if (file) alert("Choose a Python file up to 200,000 bytes.");
  };
  function versions(extra) {
    const select=$("select");
    const items=[...extra, ["Adjustable starter",driver()],["Passing starter",starterCode("balanced","early")],
      ...draft.history.map(x=>[x.label,x.code])];
    select.length=1;
    items.forEach(([title],i)=>select.add(new Option(title,i)));
    select.onchange=()=>{
      if (select.value==="") return;
      const src=items[Number(select.value)][1];
      select.value="";
      replace(src);
    };
  }
  show(python || draft.mode==="python" || !settings(draft.code));
  return {versions, replace, dispose:()=>cm.toTextArea()};
}
