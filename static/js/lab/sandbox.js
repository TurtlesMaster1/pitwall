// The parent fetches pinned public assets. Only the opaque-origin frame creates
// the blob worker, so Python cannot reach app storage, cookies or the network.
const base = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
const assets = {
  "numpy-2.0.2-cp312-cp312-pyodide_2024_0_wasm32.whl": "sha384-dHE8urlDbpPTmz9Oor+RCbm41QlAXdVKUNmdPHTJegzfJnuDuq/XVFaDHQ7OjD6u",
  "pyodide-lock.json": "sha384-1cFE0bj3+mm1a83kcqiWxoaBhrf6jPPJJORlx1TComnZ0WaHwE4znlohwPXL5tUL",
  "pyodide.asm.js": "sha384-J3SxzZJh4tkb2bgoUc72zArF45FJ+ngsbiqNsmxqkkecNVpZ/bUHAM0JMp+YPVpx",
  "pyodide.asm.wasm": "sha384-wDap6JvXxf3C8g5beY3kd1xMIjAtw/oTKjTqGltdxc+B9VXnYyYBoM7hveNKilxM",
  "pyodide.js": "sha384-90so5tCKvl0xs9agU29IMKlAVzhfzFX7QO//YxQkRhJG58bBZrFN+2ZTRB026X5X",
  "python_stdlib.zip": "sha384-VLeJs79hxVEBNt1hRU5Wo7VmBcyb4sdW564EJAvEWDin3Aa3QXLHm3E5mOg2GiFH",
};

let bundle;
function load() {
  return bundle ??= Promise.all([...Object.keys(assets), "classic.zip"].map(async key => {
    const url = assets[key] ? base + key : "/assets/classic.zip";
    const r = await fetch(url, { integrity: assets[key] || "", credentials: "omit", signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error(key + " unavailable");
    return [key, await r.blob()];
  })).then(Object.fromEntries).catch(e => { bundle = null; throw e; });
}

// Serialized into the worker. Pyodide's normal resource requests resolve
// against the supplied files, even under connect-src 'none'.
function boot() {
  self.onmessage = async ({data: {files, code, course}, ports: [port]}) => {
    const send = port.postMessage.bind(port);
    self.onmessage = null;
    try {
      self.fetch = async path => {
        const key = String(path).split("/").pop();
        if (!Object.hasOwn(files, key)) throw Error("Offline");
        return new Response(files[key], {headers: {"Content-Type": key.endsWith(".wasm") ? "application/wasm" : "application/octet-stream"}});
      };
      const py = await loadPyodide({indexURL: "https://offline.invalid/", stdout() {}, stderr() {}});
      await py.loadPackage("numpy");
      py.unpackArchive(await files["classic.zip"].arrayBuffer(), "zip");
      py.globals.set("source", code);
      py.globals.set("course", course);
      send({running: true});
      const output = py.runPython("import trial\ntrial.run(course, source)");
      send({output});
    } catch (error) {
      const message = String(error);
      const line = message.lastIndexOf('File "driver.py"');
      send({error: (line < 0 ? message.trim().split("\n").slice(-4).join("\n") : message.slice(line)).slice(-1500)});
    }
  };
}

function frameMain() {
  addEventListener("message", ({data, ports: [port]}) => {
    const js = new Blob([data.files["pyodide.asm.js"], "\n", data.files["pyodide.js"], "\n", data.boot], {type:"text/javascript"});
    const worker = new Worker(URL.createObjectURL(js));
    worker.postMessage(data, [port]);
    addEventListener("pagehide", () => worker.terminate(), {once:true});
  }, {once: true});
}

export async function runTest(course, code, signal, status) {
  status("Loading Python and Classic…");
  const files = await Promise.race([load(), new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {once:true});
  })]);
  signal.throwIfAborted();
  status("Starting isolated Python…");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.sandbox = "allow-scripts";
  frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:"><script>(${frameMain})();</script>`;
  const {port1, port2} = new MessageChannel();
  let timer;
  try {
    const json = await new Promise((resolve, reject) => {
      const timeout = () => reject(Error("Test timed out. Check loops in drive() and retry."));
      timer = setTimeout(timeout, 18000);
      signal.addEventListener("abort", () => reject(signal.reason), {once: true});
      port1.onmessage = ({data}) => {
        if (data.running) {
          status("Simulating at 120 Hz…");
          clearTimeout(timer);
          timer = setTimeout(timeout, 12000);
        } else if (data.error) reject(Error(data.error));
        else resolve(data.output);
      };
      frame.onload = () => frame.contentWindow.postMessage({files, course, code, boot: `(${boot})();`}, "*", [port2]);
      document.body.append(frame);
    });
    return telemetry(json, course);
  } finally {
    clearTimeout(timer);
    port1.close();
    frame.remove();
  }
}

// Python owns its entire VM, including trial.py. Only accept bounded numeric
// telemetry, fixed labels and plain text logs. Nothing here is race authority.
function telemetry(json, course) {
  const fail = () => { throw Error("Invalid simulation output. Check your driver and retry."); };
  if (typeof json !== "string" || json.length > 1000000) fail();
  const {rows, road, gates, start} = JSON.parse(json);
  function vector(points, size) {
    if (!Array.isArray(points) || points.length !== size ||
        points.some(x => !Number.isFinite(x) || Math.abs(x)>1000000)) fail();
  }
  const names = course === "sprint" ? ["Apex","You","Volt","Orbit"] : ["Apex","You"];
  vector(gates,3);
  vector([start],1);
  if (!Array.isArray(road) || road.length>400 || !Array.isArray(rows) || rows.length!==names.length) fail();
  road.forEach(p=>vector(p,3));
  for (const gate of gates) if (!road[Math.round((gate-start+25)/4)]) fail();
  rows.forEach((r,i)=>{
    if (r.name !== names[i] || typeof r.log !== "string" || !Number.isSafeInteger(r.collisions) ||
        !Array.isArray(r.splits) || r.splits.length>3 || !Array.isArray(r.trace) ||
        !r.trace.length || r.trace.length>500) fail();
    vector(r.splits, r.splits.length);
    r.trace.forEach(p=>vector(p,10));
  });
  return {rows, road, gates, start};
}
