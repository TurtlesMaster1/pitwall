// Keep samples for the field. A director cut should never erase the lap
// history. At most one point per half-pixel on the 300-unit speed trace.
export function recordSpeeds(traces,cars,length,demo=false) {
  if (!(length>0) || !cars) return;
  const field=new Set();
  for(const car of cars) {
    field.add(car.id);
    if (!Number.isFinite(car.s) || !Number.isFinite(car.v)) continue;
    const progress=Math.max(0,Math.min(1,car.s/length));
    let trace=traces.get(car.id);
    if (!trace || car.laps!==trace.lap || (demo && trace.pts.at(-1)?.[0]>progress)) {
      const prev=trace && (demo || car.laps===trace.lap+1) ? trace.pts : [];
      trace={lap:car.laps,pts:[],prev,top:0,gear:0};
      traces.set(car.id,trace);
    }
    const last=trace.pts.at(-1), bucket=Math.floor(progress*600);
    if (!last || bucket>Math.floor(last[0]*600)) trace.pts.push([progress,car.v]);
    else if (bucket===Math.floor(last[0]*600)) {
      last[0]=progress;
      last[1]=car.v;
    }
    trace.top=Math.max(trace.top,car.v);
  }
  for(const id of traces.keys()) if(!field.has(id)) traces.delete(id);
}

// Keep the decision and reason together. The unabridged race-control
// message remains available on hover and in the mobile incident log.
export function penaltyHeadline(message) {
  const text=message.replace(/^PENALTY:?\s*/i,"");
  const limits=/^(.+?): track limits, all four wheels off at (\d+) m, (\+\d+ s)(, to serve at the next stop)?$/i.exec(text);
  if(!limits) return {kind:"penalty",text,prio:3};
  const [,driver,metres,penalty,stop]=limits;
  return {kind:"penalty", key:penalty+" penalty",prio:3, detail:text,
    text:driver.replace(/#(\d+)$/," $1")+" · Track limits"+(stop?" · Next stop":" · "+metres+" m")};
}
