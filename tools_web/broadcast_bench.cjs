// Run with Playwright and Chrome against a local server. Use a fresh profile
// and count actual TemporalPass frames, including camera cuts and resizes.
// node tools_web/broadcast_bench.cjs 'http://127.0.0.1:8193/?broadcast=pit' --mode=auto --seconds=27
// --cpu=4 slows the browser main thread only. --uncapped tests throughput
// without vsync. Neither emulates a specific integrated GPU.
const { chromium } = require("playwright");
const option = (name, fallback) => process.argv.find(a=>a.startsWith("--"+name+"="))?.split("=")[1] ?? fallback;
const seconds=+option("seconds",8), cpu=+option("cpu",1), dpr=+option("dpr",1);
const uncapped=process.argv.includes("--uncapped");
const level=option("level","auto");
if (!["auto","low","medium","high"].includes(level)) throw new Error("Unknown rendering level");
const url = process.argv.slice(2).find(arg=>!arg.startsWith("--")) || "http://127.0.0.1:8193/?broadcast=pit";

async function benchmark(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor:dpr });
  if(cpu>1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate",{rate:cpu});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (/GL_INVALID|GL_OUT_OF_MEMORY|Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(level => {
    localStorage.pw_gfx = JSON.stringify({level});
    localStorage.pw_consent = JSON.stringify({ v:1, media:false, analytics:false });
    localStorage.pw_quality = "high";
  },level);
  await page.goto(url);
  console.log({cpu, uncapped, dpr, seconds});
  await page.waitForFunction(() => window.v3?.mist && v3.cars.size && v3.temporal.frame > 90, null, { timeout: 60000 });
  console.log(await page.evaluate(async () => {
    const { S } = await import("/js/store.js");
    const gl = v3.gfx.renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const { prefs } = await import("/js/graphics.js");
    return { level:prefs.level, tier:prefs.tier, rain:S.latest.weather?.rain, gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL), cars: v3.cars.size, feed:S.latest?.pitReplay ? S.latest.race.race_id : S.conn };
  }));
  const modes = option("mode","tv,chase,tcam,rear,heli,auto").split(",");
  if (process.argv.includes("--extra")) modes.push("cockpit","wheel");
  for (const cam of modes) {
    await page.evaluate(cam => v3.setCam(cam), cam);
    const sample = await page.evaluate(async seconds => {
      const next = () => new Promise(resolve => requestAnimationFrame(resolve));
      const start = await next(), frame = v3.temporal.frame;
      let last = start, rendered = frame;
      const intervals = [], canvas = v3.gfx.renderer.domElement;
      const scene=()=>v3.gfx.composer.readBuffer;
      let minWidth=scene().width, minHeight=scene().height;
      const [id,car]=v3.cars.entries().next().value;
      const initial=car.g.position.clone();
      // A full loop or long pit stop can put the car back at its starting
      // position. Measure the furthest excursion during the sample.
      let maxDisplacement=0;
      while (performance.now() < start + seconds*1000) {
        const t = await next();
        if (rendered === v3.temporal.frame) continue;
        const current=v3.cars.get(id);
        if (current) maxDisplacement=Math.max(maxDisplacement,current.g.position.distanceTo(initial));
        intervals.push(t-last);
        minWidth=Math.floor(Math.min(minWidth,scene().width));
        minHeight=Math.floor(Math.min(minHeight,scene().height));
        rendered = v3.temporal.frame;
        last = t;
      }
      intervals.sort((a,b) => a-b);
      const p = q => +intervals[Math.floor(q*intervals.length)].toFixed(1);
      return { fps: +((rendered-frame)*1000/(last-start)).toFixed(1), p95ms:p(0.95), p99ms:p(0.99),
        minInternal:[minWidth,minHeight], endInternal:[Math.floor(scene().width),Math.floor(scene().height)], output:[canvas.width,canvas.height],
        maxDisplacementM:Math.round(maxDisplacement) };
    },seconds);
    console.log(cam, JSON.stringify(sample));
    if (sample.fps < 30) errors.push(cam+" averaged below 30 fps");
    // Read the actual canvas between rendering and presentation, outside
    // the timing window. A running RAF alone can't detect a black shader.
    const ok = await page.evaluate(() => new Promise(resolve => {
      const composer = v3.gfx.composer, render = composer.render;
      composer.render = function(...args) {
        render.apply(this,args);
        this.render = render;
        const gl = v3.gfx.renderer.getContext(), rgb = new Uint8Array(4);
        for (const u of [0.25,0.5,0.75]) {
          gl.readPixels(gl.drawingBufferWidth*u, gl.drawingBufferHeight*0.5,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
          if (rgb[0]+rgb[1]+rgb[2] > 0) return resolve(true);
        }
        resolve(false);
      };
    }));
    if (!ok) errors.push(cam+" returned a black frame");
  }
  if (errors.length) throw new Error(errors.slice(0,5).join("\n"));
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu",...(uncapped ? ["--disable-frame-rate-limit","--disable-gpu-vsync"] : [])] });
  try { await benchmark(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
