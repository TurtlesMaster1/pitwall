// A low, continuous terrain mesh behind the circuit. Build the crest in
// world coordinates so foreground trees and distant ridges move at
// different rates under a panning lens. Coordinates are still game XY.
import * as THREE from "three";

export function terrain(scene,{cx,cy,minx,maxx,miny,maxy},seed) {
  // A sixth-order superellipse encloses the bounding rectangle. Expand
  // enough to keep even the corner of the paddock on flat ground.
  const ax=((maxx-minx)/2+122)*Math.pow(2,1/6);
  const ay=((maxy-miny)/2+122)*Math.pow(2,1/6);
  const phase=((seed || 0)%1024)*0.006136;
  function base(c,s) {
    return Math.pow((c/ax)**6+(s/ay)**6,-1/6);
  }
  function ridge(d,x,y) {
    if (d<=0) return 0;
    const shoulder=Math.min(1,d/149);
    const low=Math.sin(x*0.009+y*0.003+phase)*0.31+Math.cos(y*0.018-0.2*phase)*0.19;
    const roll=Math.sin(x*0.027-y*0.013+phase)*0.19+Math.sin(y*0.046+x*0.022)*0.088;
    const peak=0.65+low+roll+0.12*Math.sin(d*0.044);
    return shoulder*shoulder*(3-2*shoulder)*Math.max(5,20+peak*26+0.056*d);
  }
  const rings=[0,28,53,78,102,130,154,183,215,251,292,351,418,506,625,785];
  const samples=320, pos=[], faces=[], colors=[];
  for(let j=0;j<rings.length;j++) {
    const d=rings[j];
    for(let i=0;i<samples;i++) {
      const angle=i*2*Math.PI/samples, c=Math.cos(angle), s=Math.sin(angle);
      const r=base(c,s)+d, x=c*r,y=s*r;
      const h=ridge(d,x,y);
      pos.push(cx+x,h-0.18,-cy-y);
      const exposed=0.5+0.24*Math.sin(0.025*x+phase)+0.17*Math.cos(0.034*y)+0.09*Math.sin(0.21*x+0.16*y);
      colors.push(0.019+0.062*exposed,0.046+0.082*exposed,0.03+0.035*exposed);
      if(j) {
        const a=(j-1)*samples+i,b=(j-1)*samples+(i+1)%samples;
        faces.push(a,a+samples,b,b,a+samples,b+samples);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  mesh.name="Circuit hills";
  mesh.userData.noAO=true;
  scene.add(mesh);

  // Sample the same slopes when planting distant woodland. Sink roots
  // slightly to cover the difference between the grid and its interpolant.
  return (x,y)=>{
    x-=cx; y-=cy;
    if(Math.abs(x)<(maxx-minx)/2+120 && Math.abs(y)<(maxy-miny)/2+120) return 0;
    const r=Math.hypot(x,y),d=r-base(x/r,y/r);
    return d<=0 || d>785 ? 0 : Math.max(0,ridge(d,x,y)-1.5);
  };
}
