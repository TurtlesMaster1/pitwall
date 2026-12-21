// Surface detail in the same car coordinates as uploaded liveries.
import * as THREE from "three";
import { LIV, prepTexture } from "./livery.js";

// Give cars without a custom skin a race number, engine cover graphics,
// inspection marks and a contrasting lower sill. Both sides read forwards.
export function raceTrim(car) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LIV.size;
  const ctx = canvas.getContext("2d");
  const number = String(car.num ?? car.slot+1);
  const name = String(car.owner || car.name || "PITWALL").split("#")[0].toUpperCase().slice(0,15);
  const ink = "#10141b", white = "#f4f5ee";
  function label(text, x, y, h, w, color=white) {
    ctx.font = 'italic 900 '+h+'px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(1,h*0.075);
    ctx.strokeStyle = ink;
    ctx.strokeText(text,x,y,w);
    ctx.fillStyle = color;
    ctx.fillText(text,x,y,w);
  }
  for (const side of [1,-1]) {
    ctx.save();
    const row = side === 1 ? LIV.right : LIV.left;
    ctx.translate(LIV.ox + LIV.sc*(side === 1 ? -LIV.x0 : LIV.x1), row+LIV.sc*LIV.y1);
    ctx.save();
    ctx.scale(side,1);
    for (const [offset,color] of [[0,white],[3,ink]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-315,-97+offset); ctx.lineTo(-109,-52+offset);
      ctx.lineTo(70,-59+offset); ctx.lineTo(240,-22+offset);
      ctx.lineTo(-315,-10); ctx.fill();
    }
    // Access panels, quick-release fasteners and scrutineering labels.
    ctx.strokeStyle = "rgba(9,11,16,.65)";
    ctx.lineWidth = 1.2;
    for (const x of [-174,-50,64,172]) {
      ctx.beginPath(); ctx.moveTo(x,-35); ctx.lineTo(x-12,-96);
      ctx.lineTo(x+3,-120); ctx.stroke();
      for (const y of [-95,-65,-43]) {
        const u = x+(y+35)*0.19;
        ctx.fillStyle = ink; ctx.fillRect(u-1.6,y-1.6,3.2,3.2);
        ctx.fillStyle = "#b8b8b4"; ctx.fillRect(u-1,y-1,1.5,1.5);
      }
    }
    ctx.fillStyle = "#efbb27"; ctx.fillRect(75,-91,12,9);
    ctx.fillStyle = ink; ctx.fillRect(76,-88,10,2);
    ctx.restore();
    label(number,-222*side,-136,54,82);
    label(name,-87*side,-86,29,142);
    label("PITWALL", -64*side,-38,14,96);
    label("NOVA",36*side,-89,16,53);

    label("PITWALL", 392*side,-54,14,75);
    ctx.restore();
  }
  ctx.translate(LIV.ox - LIV.x0*LIV.sc, LIV.top - LIV.z0*LIV.sc);
  for (const side of [-1,1]) {
    ctx.save();
    ctx.translate(-102,side*105);
    ctx.rotate(side < 0 ? Math.PI : 0);
    label(name,0,0,29,155);
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.fillRect(120,side*20,244,2);
  }
  ctx.rotate(Math.PI/2);
  label(number,0,-282,50,41);
  label("NOVA",0,-232,14,43);
  // Pinstripes wrap over the stacked wing elements without duplicating
  // lettering on the lower plane.
  for (const side of [-1,1]) {
    ctx.fillStyle = ink; ctx.fillRect(side*75-11,379,22,110);
    ctx.fillStyle = white; ctx.fillRect(side*75-3,379,6,110);
  }
  return prepTexture(new THREE.CanvasTexture(canvas));
}

// Build the droplet profile in millimetres, then differentiate it in the
// screen-space tangent frame. Fade subpixel features to roughness instead of
// allowing them to sparkle across the whole car on long lenses.
export function weatherPaint(shader, noise) {
  shader.fragmentShader = noise + shader.fragmentShader
    .replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      vec3 panel = vLivP;
      vec2 skin = vec2(panel.x+panel.z*0.31, panel.y+abs(panel.z)*0.76);
      float footprint = max(0.00001,length(fwidth(panel)));
      float streaks = vn(skin*vec2(5.0,85.0)) * 0.6 + vn(skin*vec2(18.0,205.0))*0.4;
      float grime = (1.0-smoothstep(0.14,0.82,panel.y)) * (0.26+1.02*streaks);
      float chips = smoothstep(0.68,0.91,vn(skin*165.0))*(1.0-smoothstep(0.004,0.018,footprint));
      float dirt = clamp(grime*0.63 + chips*(0.39+grime),0.0,0.88);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.047,0.036,0.029),dirt);
      vec2 grid = skin*vec2(64.0,98.0);
      vec2 id = floor(grid);
      vec2 point = fract(grid)-0.5 + (vec2(h21(id),h21(id+19.7))-0.5)*0.34;
      float bead = max(0.0, 1.0-dot(point,point)*mix(10.0,48.0,h21(id-2.1)));
      float film = paintWet*(1.0-smoothstep(0.001,0.009,footprint));
      float relief = (bead*bead*0.0011 + (streaks-0.5)*0.00021)*film;
      float weave = sin(1380.0*(skin.x+skin.y))*sin(1380.0*(skin.x-skin.y));
      diffuseColor.rgb *= 1.0+0.3*weave*carbon*(1.0-smoothstep(0.0006,0.003,footprint));
    `)
    .replace("#include <lights_physical_fragment>", `
      roughnessFactor = clamp(roughnessFactor + dirt*0.22 + (streaks-0.5)*0.14,0.14,0.89);
      #include <lights_physical_fragment>
    `)
    .replace("#include <lights_fragment_begin>", `
      vec3 dxP = dFdx(-vViewPosition), dyP = dFdy(-vViewPosition);
      vec3 du = cross(dyP,clearcoatNormal), dv = cross(clearcoatNormal,dxP);
      float jac = dot(dxP,du);
      vec3 slope = sign(jac)*(dFdx(relief)*du+dFdy(relief)*dv)/max(abs(jac),1e-10);
      clearcoatNormal = normalize(clearcoatNormal-slope);
      material.clearcoatRoughness = clamp(0.105+0.09*streaks+0.2*dirt-0.085*film*bead,0.05,0.41);
      material.clearcoat *= (1.0-0.6*dirt)*(0.69+0.31*paintWet);
      #include <lights_fragment_begin>
    `);
}

// Contact patch vibration in road coordinates. The suspension rings briefly
// after leaving a kerb. The onboard camera takes the same motion as the tub.
export function suspension(m, car, dt) {
  const speed = Math.min(1,(car.v || 0)/72);
  m.travel = ((m.travel || 0)+dt*(car.v || 0))%4096;
  m.bump = Math.max((m.bump || 0)*Math.exp(-dt*12), car.surf === "kerb" ? 1 : car.surf === "grass" ? 1.3 : 0);
  const t = m.travel, amplitude = speed*(0.004+0.016*m.bump);
  m.bounce = amplitude*(Math.sin(t*0.81)+0.44*Math.sin(t*1.73));
  m.body.position.y = m.heave + m.bounce;
  m.body.rotation.z += amplitude*0.52*Math.sin(t*0.81+1.2);
  m.body.rotation.x += amplitude*0.68*Math.sin(t*1.24);
}

export function helmet({ helmet, pal }) {
  helmet.onBeforeCompile = shader => {
    shader.uniforms.trim = {value:pal.secondary};
    shader.vertexShader = "varying vec3 shell;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n shell=position;");
    shader.fragmentShader = "uniform vec3 trim; varying vec3 shell;\n"+shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float line = abs(shell.z)+0.014*sin(14.0*shell.x+shell.y*24.0);
        float stripe = 1.0-smoothstep(0.022,0.024,abs(line-0.056));
        diffuseColor.rgb = mix(diffuseColor.rgb,trim,stripe);
        float piping = 1.0-smoothstep(0.002,0.003,abs(abs(line-0.056)-0.023));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.012,0.014,0.018),piping);`);
  };
}
