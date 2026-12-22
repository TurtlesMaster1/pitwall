// Cap work in physical pixels, including on Retina displays. A 100% preset
// aims for 1080p. The resolution slider scales the budget in each dimension.
export function limits(width, height, dpr, scale, mobile) {
  const pixels = mobile ? 1280 * 720 : 1920 * 1080;
  const max = scale * Math.min(dpr, Math.sqrt(pixels / Math.max(1,width*height)));
  return { max, min: Math.min(0.65, max * 0.6) };
}

// Target a 33.3 ms interval. Ignore isolated shader compiles but count
// repeated slow frames. Recovery requires sustained headroom to avoid
// expensive target reallocations every time the director changes cameras.
export function adapt(gov, seconds, now, ratio, ao) {
  if (seconds <= 0 || seconds > 0.5) return ratio;
  gov.ema += (Math.min(65, seconds*1000) - gov.ema) * 0.09;
  // A browser capped at 30 Hz sits just under the budget. A single missed
  // presentation (first use of a cockpit shader, for example) can push the
  // moving average above 34 ms for half a second. Count actual misses too.
  gov.misses = Math.min(8,Math.max(0,(gov.misses || 0) + (seconds > 0.034 ? 1 : -0.15)));
  if (gov.ema > 22) gov.headroom = now;
  if (now - gov.at < 1000) return ratio;
  if (gov.ema > 34 && gov.misses >= 3) {
    gov.at = now;
    gov.misses = 0;
    if (ao) { gov.aoOff = true; return ratio; }
    return Math.max(gov.min, ratio * (gov.ema > 42 ? 0.76 : 0.88));
  }
  if (now - (gov.headroom || 0) > 4000 && ratio < gov.max) {
    gov.at = gov.headroom = now;
    return Math.min(gov.max, ratio * 1.1);
  }
  return ratio;
}
