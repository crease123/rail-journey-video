import project from '/project.js';
import * as THREE from '/vendor/three.module.js';
import {faces} from '/train-form.js';
const W=1920,H=1080;
const T_START=12, T_END=285, T_TOTAL=300;
const T0=project.startClockMinutes;
let REAL_MIN=0, durationSeconds=0, STATIONS=[], KM_TOTAL=0;
const GEOS=project.places;

const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const smoother=t=>{t=clamp(t,0,1);return t*t*t*(10+t*(-15+6*t));};
function bearing(a,b){
  const f1=a[1]*Math.PI/180,f2=b[1]*Math.PI/180,dl=(b[0]-a[0])*Math.PI/180;
  const y=Math.sin(dl)*Math.cos(f2);
  const x=Math.cos(f1)*Math.sin(f2)-Math.sin(f1)*Math.cos(f2)*Math.cos(dl);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
let ROUTE=null,N=0,KMS=null,PTS=null,ELE=null,ELE_S=null,BRG_TAB=null;
let railHeight, tunnels;
function idxAtKm(km){
  if(km<=KMS[0])return 0;
  if(km>=KMS[N-1])return N-1;
  let lo=0,hi=N-1;
  while(hi-lo>1){const m=(lo+hi)>>1; if(KMS[m]<=km)lo=m;else hi=m;}
  return lo;
}
function sample(km){
  km=clamp(km,KMS[0],KMS[N-1]);
  const i=idxAtKm(km),j=Math.min(i+1,N-1);
  const t=KMS[j]>KMS[i]?(km-KMS[i])/(KMS[j]-KMS[i]):0;
  return {lon:lerp(PTS[i][0],PTS[j][0],t),lat:lerp(PTS[i][1],PTS[j][1],t),
          ele:lerp(ELE[i],ELE[j],t),eleS:lerp(ELE_S[i],ELE_S[j],t)};
}
function brgAt(km){
  km=clamp(km,0,KM_TOTAL);
  const f=km/1;                       // 表间隔 1 km
  const i=clamp(Math.floor(f),0,BRG_TAB.length-2), t=f-i;
  const turn=((BRG_TAB[i+1]-BRG_TAB[i]+540)%360)-180;
  return BRG_TAB[i]+turn*smooth(t);
}
let timeKnots=[],portalKnots=[];
function timeMap(t, inverse=false){
  const i=inverse?1:0, j=1-i;
  for(let n=1;n<timeKnots.length;n++){
    const a=timeKnots[n-1],b=timeKnots[n];
    if(t<=b[i])return lerp(a[j],b[j],clamp((t-a[i])/(b[i]-a[i]),0,1));
  }
  return timeKnots.at(-1)[j];
}
function realMinAtVideo(t){
  const radius=.20;
  for(const [before,knot,after] of portalKnots){
    const [center,minute]=knot;
    if(Math.abs(t-center)>=radius) continue;
    const left=(minute-before[1])/(center-before[0]);
    const right=(after[1]-minute)/(after[0]-center);
    const x=(t-center+radius)/(2*radius);
    return minute-left*radius+2*radius*(left*x+(right-left)*(x*x*x-.5*x*x*x*x));
  }
  return timeMap(t);
}
function videoAtRealMin(m){return timeMap(m,true);}
function setupTiming(){
  const base=m=>T_START+m/REAL_MIN*(T_END-T_START);
  const events=STATIONS.flatMap(s=>s.dep!==null&&s.arr!==null?[{m:s.arr,ext:.38},{m:s.dep,ext:0}]:[]);
  // Allow the selected tunnel portals to be seen at reduced simulated speed.
  const portals=tunnels.find(([a,b])=>a===project.featuredTunnelKm?.[0]&&b===project.featuredTunnelKm?.[1]);
  if(portals){
    for(const k of portals){
      const arr=STATIONS.find(s=>s.km>k); const dep=STATIONS[STATIONS.indexOf(arr)-1];
      const u=Math.acos(1-2*(k-dep.km)/(arr.km-dep.km))/Math.PI;
      const m=lerp(dep.dep,arr.arr,u);
      events.push({m:m-.12,ext:1.1},{m:m+.12,ext:0});
    }
  }
  let extra=0; const sum=events.reduce((a,b)=>a+b.ext,0);
  timeKnots=[[T_START,0],...events.sort((a,b)=>a.m-b.m).map(o=>{
    const t=base(o.m)+extra-o.m/REAL_MIN*sum;extra+=o.ext;return [t,o.m];
  }),[T_END,REAL_MIN]];
  portalKnots=timeKnots.flatMap((k,i)=>i>0&&i<timeKnots.length-1&&!Number.isInteger(k[1])?[[timeKnots[i-1],k,timeKnots[i+1]]]:[]);
  window.__timing=timeKnots;
  window.__portals=portals;
}
function kmAtRealMin(m){
  if(m<=0)return 0;
  if(m>=REAL_MIN)return KM_TOTAL;
  for(let i=0;i<STATIONS.length-1;i++){
    const a=STATIONS[i],b=STATIONS[i+1];
    if(m>=a.dep&&m<=b.arr){
      const u=clamp((m-a.dep)/(b.arr-a.dep||1),0,1);
      return lerp(a.km,b.km,0.5-0.5*Math.cos(Math.PI*u));   // 缓入缓出
    }
    if(m>b.arr&&m<b.dep) return b.km;                        // 停站：留在本站
  }
  return KM_TOTAL;
}

// ---------- 地图 ----------
const map=new maplibregl.Map({
  container:'map',
  style:{version:8,
    sources:{
      ...(project.imageryTiles?{sat:{type:'raster',tiles:[new URL(project.imageryTiles,location.origin).href.replaceAll('%7B','{').replaceAll('%7D','}')],tileSize:256,minzoom:3,maxzoom:17}}:{}),
      ...(project.terrainTiles?{dem:{type:'raster-dem',tiles:[new URL(project.terrainTiles,location.origin).href.replaceAll('%7B','{').replaceAll('%7D','}')],encoding:'terrarium',tileSize:256,minzoom:3,maxzoom:14}}:{})
    },
    layers:[{id:'skybg',type:'background',paint:{'background-color':'#304850'}},
      ...(project.imageryTiles?[{id:'sat',type:'raster',source:'sat',paint:{'raster-fade-duration':0}}]:[])]
  },
  center:project.startOverview.center,zoom:project.startOverview.zoom,pitch:40,bearing:0,
  antialias:true,preserveDrawingBuffer:true,fadeDuration:0,
  attributionControl:false,maxPitch:85
});
map.setMaxTileCacheSize?.(2048);
window.__map=map;
if(project.terrainTiles) map.on('load',()=>map.setTerrain({source:'dem',exaggeration:1.0}));

// [结束时间, 视高, 俯仰, 行进方向偏角, 列车水平偏移, 列车垂直偏移]
const SHOTS=project.shots;
const TRANS=4.6;
function paramsAt(t){
  let i=0;
  while(i<SHOTS.length-1&&t>=SHOTS[i][0])i++;
  const [end,alt,pitch,yaw,x,y]=SHOTS[i];
  const u=i<SHOTS.length-1?smoother((t-end+TRANS)/TRANS):0;
  const [,nextAlt,nextPitch,nextYaw,nextX,nextY]=SHOTS[Math.min(i+1,SHOTS.length-1)];
  return {alt:Math.exp(lerp(Math.log(alt),Math.log(nextAlt),u)),pitch:lerp(pitch,nextPitch,u),
    yaw:lerp(yaw,nextYaw,u),x:lerp(x,nextX,u),y:lerp(y,nextY,u)};
}
const FOV_H=1.5;
function zoomForAltitude(lat,h,pitch){
  const mpp=h/(FOV_H*H*Math.cos(pitch*Math.PI/180));
  return Math.log2(156543.03392*Math.cos(lat*Math.PI/180)/mpp);
}
function cameraFor(t){
  const m=realMinAtVideo(t), km=kmAtRealMin(m), pr=paramsAt(t);
  const portalDistance=Math.min(...(window.__portals??[Infinity]).map(x=>Math.abs(km-x)));
  const portalView=smoother((3.9-portalDistance)/3.55);
  pr.alt=Math.exp(lerp(Math.log(pr.alt),Math.log(1390),portalView));
  pr.pitch=lerp(pr.pitch,27,portalView);
  pr.yaw=lerp(pr.yaw,37,portalView);
  pr.x=lerp(pr.x,-84,portalView);pr.y=lerp(pr.y,78,portalView);
  const brg=brgAt(km), tgt=sample(km);
  return {km,pr,brg,pitch:pr.pitch,h:pr.alt,alt:pr.alt,tgt};
}
function framingPadding(x,y){
  return {left:Math.max(0,x*2),right:Math.max(0,-x*2),top:Math.max(0,y*2),bottom:Math.max(0,-y*2)};
}
function setFrameCamera(options,elevation){
  // This bundled MapLibre build otherwise resets the camera anchor on DEM tile loads.
  map._elevationFreeze=true;
  map.transform.elevation=elevation;
  map._getTransformForUpdate().elevation=elevation;
  map.jumpTo(options);
  window.__frameCamera={...options,elevation};
}
function applyCamera(c){
  const z=zoomForAltitude(c.tgt.lat,c.h,c.pitch);
  setFrameCamera({center:[c.tgt.lon,c.tgt.lat],zoom:clamp(z,3,19.5),
    pitch:c.pitch,bearing:(c.brg+c.pr.yaw+360)%360,padding:framingPadding(c.pr.x,c.pr.y)},c.tgt.eleS);
}

const trainOrigin=new THREE.Vector3();
const trainWorld=new THREE.Matrix4();
const trainLength=270;
const longitudinalScale=.746;
const widthScale=.72;
const heightScale=.42;
const faceColors=faces.map(face=>new THREE.Color(face.color));
let trainCamera, trainRenderer, trainScene, trainMesh;
const maxVertices=faces.reduce((sum,face)=>sum+(face.points.length+2)*3,0)*2;

function railSample(km){
  const index=Math.min(N-2,idxAtKm(km));
  const next=index+1;
  const f=(km-KMS[index])/(KMS[next]-KMS[index]||1);
  return {lon:lerp(PTS[index][0],PTS[next][0],f), lat:lerp(PTS[index][1],PTS[next][1],f),
    height:lerp(railHeight[index],railHeight[next],clamp(f,0,1))};
}

function clipAt(points, boundary, keepRight){
  const result=[];
  for(let i=0;i<points.length;i++){
    const a=points[i], b=points[(i+1)%points.length];
    const insideA=keepRight?a[0]>=boundary:a[0]<=boundary;
    const insideB=keepRight?b[0]>=boundary:b[0]<=boundary;
    if(insideA) result.push(a);
    if(insideA!==insideB){
      const f=(boundary-a[0])/(b[0]-a[0]);
      result.push([boundary,lerp(a[1],b[1],f),lerp(a[2],b[2],f)]);
    }
  }
  return result;
}

const trainLayer={
  id:'train3d',type:'custom',renderingMode:'3d',
  onAdd(map,gl){
    trainRenderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:true});
    trainRenderer.autoClear=false;
    trainCamera=new THREE.Camera();
    trainScene=new THREE.Scene();
    const geometry=new THREE.BufferGeometry();
    for(const name of ['position','color']){
      geometry.setAttribute(name,new THREE.BufferAttribute(new Float32Array(maxVertices*3),3).setUsage(THREE.DynamicDrawUsage));
    }
    trainMesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
    trainMesh.frustumCulled=false;
    trainScene.add(trainMesh);
  },
  render(gl,matrix){
    if(!trainMesh?.geometry.drawRange.count) return;
    trainCamera.projectionMatrix.fromArray(matrix).multiply(trainWorld.makeTranslation(trainOrigin.x,trainOrigin.y,trainOrigin.z-map.transform.elevation*map.transform._pixelPerMeter/map.transform.worldSize));
    trainRenderer.resetState();
    trainRenderer.clearDepth();
    trainRenderer.render(trainScene,trainCamera);
  }
};

function updateTrain3D(camera){
  const frontKm=camera.km+trainLength*longitudinalScale/2000;
  const rearKm=frontKm-trainLength*longitudinalScale/1000;
  const open=[];
  let cursor=rearKm;
  for(const [entry,exit] of tunnels){
    if(exit<=cursor) continue;
    if(entry>=frontKm) break;
    if(entry>cursor) open.push([cursor,entry]);
    cursor=Math.max(cursor,exit);
  }
  if(cursor<frontKm) open.push([cursor,frontKm]);
  window.__trainVisible=+(open.reduce((sum,[a,b])=>sum+b-a,0)/(frontKm-rearKm)).toFixed(3);
  const geometry=trainMesh.geometry;
  if(!open.length){ geometry.setDrawRange(0,0); return; }
  const center=railSample(camera.km);
  const anchor=maplibregl.MercatorCoordinate.fromLngLat([center.lon,center.lat],center.height);
  trainOrigin.set(anchor.x,anchor.y,anchor.z);
  const wideReadability=1+0.82*smooth((camera.alt-1800)/6000);
  const position=geometry.getAttribute('position'), color=geometry.getAttribute('color');
  const poses=new Map();
  const project=([x,y,z])=>{
    let pose=poses.get(x);
    if(!pose){
      const km=frontKm+x*longitudinalScale/1000;
      const p=railSample(km);
      const a=railSample(km-.015), b=railSample(km+.015);
      const yaw=bearing([a.lon,a.lat],[b.lon,b.lat])*Math.PI/180;
      const mc=maplibregl.MercatorCoordinate.fromLngLat([p.lon,p.lat],p.height);
      pose={x:mc.x-anchor.x,y:mc.y-anchor.y,z:mc.z-anchor.z,scale:mc.meterInMercatorCoordinateUnits(),yaw};
      poses.set(x,pose);
    }
    const {x:bx,y:by,z:bz,scale,yaw}=pose;
    return [bx+Math.cos(yaw)*y*widthScale*wideReadability*scale,by+Math.sin(yaw)*y*widthScale*wideReadability*scale,bz+z*heightScale*scale];
  };
  let vertex=0;
  for(const [a,b] of open){
    const min=(a-frontKm)*1000/longitudinalScale-.000001;
    const max=(b-frontKm)*1000/longitudinalScale+.000001;
    for(let i=0;i<faces.length;i++){
      const face=faces[i];
      const polygon=clipAt(clipAt(face.points,min,true),max,false).map(project);
      const {r,g,b}=faceColors[i];
      for(let k=1;k<polygon.length-1;k++){
        for(const v of [polygon[0],polygon[k],polygon[k+1]]){
          position.setXYZ(vertex,...v);
          color.setXYZ(vertex++,r,g,b);
        }
      }
    }
  }
  position.needsUpdate=true;
  color.needsUpdate=true;
  geometry.setDrawRange(0,vertex);
}

const labelEls=[];
function el(id){return document.getElementById(id);}
function initLabels(){
  for(const s of STATIONS){
    const d=document.createElement('div'); d.className='place sta'+(s.arr===null||s.dep===null?' big':'');
    d.textContent=s.name;
    document.querySelector('.hud').appendChild(d);
    const p=sample(s.km);
    labelEls.push({el:d,lon:p.lon,lat:p.lat,type:'sta',km:s.km});
    const dot=document.createElement('div'); dot.className='stadot';
    dot.style.cssText='position:absolute;left:0;top:0;width:16px;height:16px;border-radius:50%;border:3px solid rgba(255,255,255,.95);box-shadow:0 0 12px rgba(90,200,255,.9),0 2px 6px rgba(0,0,0,.5);background:rgba(90,180,255,.35);pointer-events:none;';
    document.querySelector('.hud').appendChild(dot);
    labelEls.push({el:dot,lon:p.lon,lat:p.lat,type:'dot',km:s.km});
  }
  for(const g of GEOS){
    const d=document.createElement('div'); d.className='place geo';
    const title=document.createElement('span'), subtitle=document.createElement('span');
    title.className='zh';title.textContent=g.n;subtitle.className='sub';subtitle.textContent=g.sub;
    d.append(title, subtitle);
    document.querySelector('.hud').appendChild(d);
    labelEls.push({el:d,lon:g.lon,lat:g.lat,type:'geo',km:g.km});
  }
}

// North-up overview, geographically aligned with the satellite export.
let miniBase;
function buildMinimap(image){
  const c=el('minimap'), w=c.width,h=c.height;
  const longs=PTS.map(p=>p[0]),lats=PTS.map(p=>p[1]);
  const west=longs.reduce((a,b)=>Math.min(a,b)), east=longs.reduce((a,b)=>Math.max(a,b));
  const south=lats.reduce((a,b)=>Math.min(a,b)), north=lats.reduce((a,b)=>Math.max(a,b));
  const lonPad=Math.max(.012,(east-west)*.13),latPad=Math.max(.012,(north-south)*.22);
  const [minLon,minLat,maxLon,maxLat]=project.overviewBounds??[west-lonPad,south-latPad,east+lonPad,north+latPad];
  const X=lon=>w*(lon-minLon)/(maxLon-minLon);
  const Y=lat=>h*(maxLat-lat)/(maxLat-minLat);
  const base=document.createElement('canvas');base.width=w;base.height=h;
  const g=base.getContext('2d');
  g.fillStyle='#10222a';g.fillRect(0,0,w,h);
  if(image){g.filter='saturate(.45) brightness(.57)';g.drawImage(image,0,0,w,h);g.filter='none';}
  const shading=g.createLinearGradient(0,0,0,h);
  shading.addColorStop(0,'rgba(6,22,30,.12)');shading.addColorStop(1,'rgba(6,22,30,.60)');
  g.fillStyle=shading;g.fillRect(0,0,w,h);
  const points=[];
  for(let i=0;i<PTS.length;i+=24) points.push([X(PTS[i][0]),Y(PTS[i][1]),KMS[i]]);
  points.push([X(PTS.at(-1)[0]),Y(PTS.at(-1)[1]),KM_TOTAL]);
  const full=new Path2D(); points.forEach(([x,y],i)=>i?full.lineTo(x,y):full.moveTo(x,y));
  g.lineCap='round';g.lineJoin='round';g.strokeStyle='rgba(8,18,26,.86)';g.lineWidth=10;g.stroke(full);
  g.strokeStyle='#a3b6bc';g.lineWidth=4.2;g.stroke(full);
  const key=new Map(STATIONS.filter((st,i)=>st.miniLabel||i===0||i===STATIONS.length-1)
    .map((st,i)=>[st.name,st.miniLabel??[0,i%2?28:-24,'center']]));
  const markers=STATIONS.map(st=>{const p=sample(st.km);return {st,x:X(p.lon),y:Y(p.lat),label:key.get(st.name)};});
  miniBase={base,points,markers,X,Y};
}
function drawMinimap(km){
  const canvas=el('minimap'),g=canvas.getContext('2d'), {base,points,markers,X,Y}=miniBase;
  g.drawImage(base,0,0);
  const pos=sample(km),x=X(pos.lon),y=Y(pos.lat);
  g.beginPath();g.moveTo(points[0][0],points[0][1]);
  for(const [px,py,d] of points){if(d>=km)break;g.lineTo(px,py);}
  g.lineTo(x,y);g.lineCap='round';g.lineJoin='round';g.lineWidth=6;g.strokeStyle='#8df1ad';g.stroke();
  for(const {st,x,y,label} of markers){
    g.beginPath();g.arc(x,y,label?5:2.8,0,2*Math.PI);
    g.fillStyle=st.km<=km+.003?'#a9ffbf':'#e0ebed';g.fill();
    if(!label)continue;
    const [dx,dy,align]=label;
    g.font='600 25px PingFang SC, sans-serif';g.textAlign=align;g.textBaseline='middle';
    g.strokeStyle='#10222a';g.lineWidth=5;g.strokeText(st.name,x+dx,y+dy);
    g.fillStyle='#f4fbfb';g.fillText(st.name,x+dx,y+dy);
  }
  g.beginPath();g.arc(x,y,19,0,2*Math.PI);g.fillStyle='rgba(138,255,169,.28)';g.fill();
  g.beginPath();g.arc(x,y,10,0,2*Math.PI);g.fillStyle='#68f69b';g.fill();
  g.strokeStyle='white';g.lineWidth=3;g.stroke();
  const pct=Math.min(100,Math.floor(km/KM_TOTAL*100+1e-6));
  el('miniPercent').textContent=`${pct}%`;
  el('miniDistance').textContent=`${Math.round(km).toLocaleString('en-US')} / ${Math.round(KM_TOTAL).toLocaleString('en-US')} 公里`;
  window.__mini={km,x,y,pct};
}

// ---------- 主更新 ----------
function fmtClock(m){
  const tot=T0+Math.round(m),hh=Math.floor(tot/60)%24,mm=tot%60;
  return String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');
}
function nextStation(km){ for(const s of STATIONS) if(s.km>km+0.4) return s; return STATIONS[STATIONS.length-1]; }
function prevStation(km){ let r=STATIONS[0]; for(const s of STATIONS) if(s.km<=km+0.4) r=s; return r; }

function update(t, shot){
  const c=cameraFor(t);
  if(shot) applyOverview(c,shot);
  else applyCamera(c);
  const m=realMinAtVideo(t);
  el('clockTime').textContent=fmtClock(m);
  const cur=prevStation(c.km),nxt=nextStation(c.km);
  const stopped=STATIONS.find(s=>s.arr!==null&&s.dep!==null&&m>=s.arr&&m<s.dep);
  let sub;
  if(c.km>=KM_TOTAL-0.3) sub=`${STATIONS.at(-1).name} 到达`;
  else if(tunnels.some(([a,b])=>c.km>=a&&c.km<=b)) sub='通过隧道';
  else if(tunnels.some(([a])=>c.km>a-.4&&c.km<a)) sub='即将进入隧道';
  else if(tunnels.some(([,b])=>c.km>=b&&c.km<b+.4)) sub='驶出隧道';
  else if(stopped) sub=stopped.name+' 停靠中';
  else if(Math.abs(c.km-cur.km)<0.6 && m<=(cur.dep??0)+0.6) sub=cur.name+' 发车';
  else sub='运行中 · '+(nxt?('下一站 '+nxt.name):'');
  el('clockSub').textContent=sub;

  let card=null;
  for(const s of STATIONS){
    const tvArr=s.arr!==null?videoAtRealMin(s.arr):null;
    const tvDep=s.dep!==null?videoAtRealMin(s.dep):null;
    const p0=(tvArr??tvDep)-2.2,p1=(tvDep??tvArr)+2.4;
    if(t>=p0&&t<=p1) card={s,a:t-p0,b:p1-t};
  }
  const cardEl=el('card');
  if(card){
    const s=card.s;
    el('cardName').textContent=s.name;
    el('cardRole').textContent=s.role||(s.arr!==null&&s.dep!==null?'停靠站':'');
    el('cardTime').textContent=
      s.arr!==null&&s.dep!==null?`到达 ${fmtClock(s.arr)} · 开车 ${fmtClock(s.dep)} · 停 ${s.dep-s.arr} 分`
      :s.arr!==null?`终到 ${fmtClock(s.arr)}`:`始发 ${fmtClock(s.dep)}`;
    el('cardKm').textContent=`路线约 ${s.km.toFixed(0)} km`;
    const o=smooth(Math.min(card.a/0.9,1))*smooth(Math.min(card.b/0.9,1));
    cardEl.style.opacity=o; cardEl.style.transform=`translateX(${(1-o)*-24}px)`;
  } else cardEl.style.opacity=0;

  el('nextName').textContent=stopped?`${stopped.name}停靠`:(c.km>=KM_TOTAL-.001?`已到${STATIONS.at(-1).name}`:nxt.name);
  el('nextMeta').textContent=c.km>=KM_TOTAL-.001?`${fmtClock(REAL_MIN)} 到达`:stopped?`${fmtClock(stopped.dep)} 发车`:`下一站 · ${fmtClock(nxt.arr??REAL_MIN)} 到`;
  el('barIn').style.width=(c.km/KM_TOTAL*100).toFixed(2)+'%';
  drawMinimap(c.km);

  updateTrain3D(c);

  for(const L of labelEls){
    if(t<7.2){ L.el.style.opacity=0; L.el.style.display='none'; continue; }
    const sp=map.project([L.lon,L.lat]);
    if(L.type==='dot'){
      const dd=Math.abs(L.km-c.km), op=dd<10?1-smooth((dd-6)/4):0;
      L.el.style.opacity=op; L.el.style.display=op>0.02?'block':'none';
      if(op>0.02) L.el.style.transform=`translate(${sp.x-8}px,${sp.y-8}px)`;
      continue;
    }
    const onScreen=sp.x>-260&&sp.x<W+260&&sp.y>-160&&sp.y<H+160;
    const dd=Math.abs(L.km-c.km);
    const win=L.type==='sta'?18:30;
    let op=0;
    if(onScreen&&dd<win) op=(1-smooth((dd-(L.type==='sta'?4:10))/(win-4)))*0.92;
    L.el.style.opacity=op;
    if(op>0.01){
      L.el.style.display='block';
      L.el.style.transform=`translate(${sp.x}px,${sp.y}px) translate(-50%,-165%) scale(${(0.94+0.06*op).toFixed(3)})`;
    } else L.el.style.display='none';
  }


  const tt=el('titlecard');
  const oTitle=0;
  tt.style.opacity=oTitle; tt.style.display=oTitle>0.01?'flex':'none';
  el('fadeBlack').style.opacity=0;
  window.__cam={t, visibleFraction:window.__trainVisible,stopped:stopped?.name??null,km:c.km,alt:c.alt,h:c.h,pitch:c.pitch,brg:c.brg,yaw:c.pr.yaw,tgt:[c.tgt.lon,c.tgt.lat]};
}

const mapLoaded=new Promise(r=>{ if(map.loaded()) r(); else map.once('load',r); });
function buildScene(){
  const outside=[];
  const coordinate=km=>{const p=railSample(km);return [p.lon,p.lat];};
  let last=0,index=0;
  for(const [entry,exit] of [...tunnels,[KM_TOTAL,KM_TOTAL]]){
    const part=[coordinate(last)];
    while(index<N&&KMS[index]<=last)index++;
    while(index<N&&KMS[index]<entry)part.push(PTS[index++]);
    if(entry>last) outside.push([...part,coordinate(entry)]);
    last=exit;
  }
  map.addSource('route',{type:'geojson',data:{type:'Feature',geometry:{type:'MultiLineString',coordinates:outside},properties:{}}});
  map.addLayer({id:'route-glow',type:'line',source:'route',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{'line-color':'#46ff9b','line-width':['interpolate',['linear'],['zoom'],8,2.4,12,5,16,11],
           'line-blur':['interpolate',['linear'],['zoom'],8,4,12,8,16,14],'line-opacity':0.32}});
  map.addLayer({id:'route-core',type:'line',source:'route',
    layout:{'line-cap':'round','line-join':'round'},
    paint:{'line-color':'#c8ff6a','line-width':['interpolate',['linear'],['zoom'],8,0.9,12,1.8,16,3.4],'line-opacity':0.324}});
  map.addLayer(trainLayer);
}
function precompute(){
  // 平滑海拔（±4 km），用于把相机高度与地形解耦
  const w=Math.round(2300/35);
  const pre=new Float64Array(N+1);
  for(let i=0;i<N;i++) pre[i+1]=pre[i]+ELE[i];
  ELE_S=new Array(N);
  for(let i=0;i<N;i++){
    const a=Math.max(0,i-w),b=Math.min(N,i+w+1);
    ELE_S[i]=(pre[b]-pre[a])/(b-a);
  }
  // 平滑航向表（每 1 km，±2.5 km 弦 + ±2 km 向量平均）
  const raw=[];
  for(let k=0;k<=Math.ceil(KM_TOTAL);k+=1){
    const a=sample(Math.max(0,k-2.5)),b=sample(Math.min(KM_TOTAL,k+2.5));
    const r=bearing([a.lon,a.lat],[b.lon,b.lat])*Math.PI/180;
    raw.push([Math.cos(r),Math.sin(r)]);
  }
  BRG_TAB=[];
  for(let i=0;i<raw.length;i++){
    let x=0,y=0,c=0;
    for(let j=Math.max(0,i-2);j<=Math.min(raw.length-1,i+2);j++){x+=raw[j][0];y+=raw[j][1];c++;}
    BRG_TAB.push(Math.atan2(y/c,x/c)*180/Math.PI);
  }
}
async function boot(){
  try{
    const [route,profile,stops]=await Promise.all(['/data/route.json','/data/rail-profile.json','/data/stops.json'].map(async url=>(await fetch(url)).json()));
    ROUTE=route; railHeight=profile.height; tunnels=profile.tunnels;
    PTS=ROUTE.pts; KMS=ROUTE.km; ELE=ROUTE.ele; N=PTS.length;
    STATIONS=stops; KM_TOTAL=KMS.at(-1); REAL_MIN=stops.at(-1).arr;
    durationSeconds=project.durationSeconds??Math.max(1,Math.round(KM_TOTAL*.6));
    setupTiming();
    el('journeyTitle').textContent=`${stops[0].name} → ${stops.at(-1).name}`;
    el('credits').textContent=project.credits;
    el('journeyName').textContent=project.title;
    document.title=project.title;
    window.__duration=durationSeconds;
    for(const g of GEOS) {
      let near=Infinity; g.km=0;
      for(let i=0;i<N;i+=4){ const v=(PTS[i][0]-g.lon)**2+(PTS[i][1]-g.lat)**2; if(v<near){near=v;g.km=KMS[i];} }
    }
    precompute();
    await mapLoaded;
    buildScene();
    initLabels();
    const overview=project.overviewImage?new Image():null;
    if(overview) overview.src=project.overviewImage;
    buildMinimap(overview?await overview.decode().then(()=>overview,()=>null):null);
    window.__setT(0);
    window.__ready=true;
  }catch(e){ window.__err=String(e&&e.stack||e); console.error('BOOT FAIL',e); }
}
const overviewLabel=document.createElement('div');
overviewLabel.style.cssText='position:absolute;z-index:40;left:56px;bottom:58px;color:white;font:700 64px PingFang SC,sans-serif;text-shadow:0 2px 16px #0d2023;pointer-events:none';
document.body.append(overviewLabel);
function applyOverview(c,{mode,progress}){
  const opening=mode==='start';
  const wide=opening?project.startOverview:project.endOverview;
  const wideFraction=smoother(opening?1-progress:progress);
  const stationZoom=clamp(zoomForAltitude(c.tgt.lat,c.h,c.pitch),3,19.5);
  const zoom=lerp(stationZoom,wide.zoom,wideFraction);
  // Travel across the region at wide zoom, then finish the move over the station.
  const span=2**(stationZoom-wide.zoom);
  const drift=clamp((2**(stationZoom-zoom)-1)/(span-1),0,1);
  const nearBearing=((c.brg+c.pr.yaw+540)%360)-180;
  setFrameCamera({center:[lerp(c.tgt.lon,wide.center[0],drift),lerp(c.tgt.lat,wide.center[1],drift)],
    zoom,pitch:lerp(c.pitch,0,wideFraction),bearing:nearBearing*(1-wideFraction),
    padding:framingPadding(c.pr.x*(1-wideFraction),c.pr.y*(1-wideFraction))},
    c.tgt.eleS*(1-wideFraction));
}
// 非均匀节奏可改写此映射，并用同一时间轴安排旁白。
window.__editAt=base=>base*durationSeconds/T_TOTAL;
window.__setT=elapsed=>{
  const t=clamp(elapsed/durationSeconds*T_TOTAL,0,T_TOTAL);
  const opening=t<10, closing=t>288;
  const progress=opening?clamp((t-.4)/9.4,0,1):clamp((t-288)/11.3,0,1);
  const wideFraction=opening?1-progress:closing?progress:0;
  for(const id of ['brand','clock','bar']) el(id).style.opacity=1-smooth((wideFraction-.40)/.35);
  update(t,opening||closing?{mode:opening?'start':'end',progress}:undefined);
  window.__cam.elapsed=elapsed;
  overviewLabel.textContent=(opening?project.startOverview:project.endOverview).label;
  overviewLabel.style.opacity=smooth((wideFraction-.58)/.28);
  if(opening&&progress>.70){
    el('cardName').textContent=STATIONS[0].name;
    el('cardRole').textContent='始发站';
    el('cardTime').textContent=`发车 ${fmtClock(0)}`;
    el('cardKm').textContent='路线起点';
    el('card').style.opacity=smooth((progress-.70)/.30);
  }
  el('card').style.opacity=Number(el('card').style.opacity)*(1-smooth((wideFraction-.43)/.17));
  if(closing) for(const label of labelEls) label.el.style.opacity=Number(label.el.style.opacity)*(1-smooth((progress-.52)/.25));
};
boot();
