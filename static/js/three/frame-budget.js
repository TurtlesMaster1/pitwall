// Keep the final colour pass on a stable pixel grid as the scene adapts.
// The scale slider can still supersample or request fewer output pixels.
export function limits(width, height, dpr, scale, mobile) {
  const pixels = mobile ? 1920*1080 : 2560*1440;
  const max = scale*Math.min(dpr,Math.sqrt(pixels/Math.max(1,width*height)));
  return { max, min: Math.min(max*0.76, Math.max(0.68, max*0.56)) };
}

// Prefer 60 Hz. Learn a platform's frame cap before treating repeated
// 33.3 ms intervals as misses. Never infer overload from an isolated compile.
export function adapt(gov, seconds, now, ratio) {
  if (seconds <= 0 || seconds > 0.5) return ratio;
  const ms=seconds*1000;
  if(ms<21) gov.lastFast=now;
  const fast=now-(gov.lastFast ?? -Infinity)<2500;
  const target=fast ? 1000/60 : 1000/30;
  gov.ema+=(Math.min(65,ms)-gov.ema)*0.09;
  const slow=ms>target*1.13 || (ms>20 && ms<31);
  gov.misses=Math.min(12,Math.max(0,(gov.misses || 0)+(slow ? 1 : -0.18)));
  if(ms>target*1.12 || gov.ema>target*1.05) gov.headroom=now;
  if(now-gov.at<1250) return ratio;
  if(gov.misses>=5 && gov.ema>Math.min(21,target*1.12)) {
    gov.at=now;
    gov.misses=0;
    return Math.max(gov.min,ratio*(gov.ema>=target*1.38 ? 0.79 : 0.9));
  }
  if(fast && now-(gov.headroom || 0)>5000 && ratio<gov.max) {
    gov.at=gov.headroom=now;
    return Math.min(gov.max,ratio*1.09);
  }
  return ratio;
}
