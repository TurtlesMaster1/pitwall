// Run with Playwright and Chrome against a local server. Use a fresh profile
// and count actual TemporalPass frames, including camera cuts and resizes.
// node tools_web/broadcast_bench.cjs 'http://127.0.0.1:8193/?broadcast=pit&festive=0' --mode=auto --seconds=27
// --cpu=4 slows the browser main thread only. --uncapped tests throughput
// without vsync. Neither emulates a specific integrated GPU.
const { chromium } = require("playwright");
// Add --day and/or --weather=clear|race|rain to measure other lighting.
const option = (name, fallback) => process.argv.find(a=>a.startsWith("--"+name+"="))?.split("=")[1] ?? fallback;
const seconds=+option("seconds",8), cpu=+option("cpu",1), dpr=+option("dpr",1);
const uncapped=process.argv.includes("--uncapped");
const day = process.argv.includes("--day");
const weather = process.argv.find(a=>a.startsWith("--weather="))?.slice(10) || "rain";
if (!["clear","race","rain"].includes(weather)) throw new Error("Choose clear, race or rain");
const url = process.argv.slice(2).find(arg=>!arg.startsWith("--")) || "http://127.0.0.1:8193/?broadcast=pit&festive=0";

async function benchmark(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor:dpr });
  if(cpu>1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate",{rate:cpu});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (/GL_INVALID|GL_OUT_OF_MEMORY|Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    localStorage.pw_consent = JSON.stringify({ v:1, media:false, analytics:false });
    localStorage.pw_quality = "high";
  });
  await page.goto(url);
  if(!["pit","live"].includes(new URL(url).searchParams.get("broadcast"))) {
    await page.evaluate(async ({day,weather}) => {
      const gfx = await import("/js/graphics.js");
      gfx.setGraphicsPref("broadcastDay",day);
      gfx.setGraphicsPref("broadcastWeather",weather);
      gfx.setPreset("broadcast");
    },{day,weather});
    await page.reload();
  }
  console.log({cpu, uncapped, dpr, seconds});
  await page.waitForFunction(() => window.v3?.mist && v3.cars.size && v3.temporal.frame > 90, null, { timeout: 60000 });
  console.log(await page.evaluate(async () => {
    const { S } = await import("/js/store.js");
    const gl = v3.gfx.renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const { prefs } = await import("/js/graphics.js");
    return { day:prefs.broadcastDay, weather:prefs.broadcastWeather, gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL), cars: v3.cars.size, feed:S.latest?.pitReplay ? S.latest.race.race_id : S.conn };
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
      const car=v3.cars.values().next().value.g;
      const initial=car.position.clone();
      while (performance.now() < start + seconds*1000) {
        const t = await next();
        if (rendered === v3.temporal.frame) continue;
        intervals.push(t-last);
        minWidth=Math.min(minWidth,scene().width);
        minHeight=Math.min(minHeight,scene().height);
        rendered = v3.temporal.frame;
        last = t;
      }
      intervals.sort((a,b) => a-b);
      const p = q => +intervals[Math.floor(q*intervals.length)].toFixed(1);
      return { fps: +((rendered-frame)*1000/(last-start)).toFixed(1), p95ms:p(0.95), p99ms:p(0.99),
        minInternal:[minWidth,minHeight], endInternal:[scene().width,scene().height], output:[canvas.width,canvas.height],
        movedM:Math.round(car.position.distanceTo(initial)) };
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
