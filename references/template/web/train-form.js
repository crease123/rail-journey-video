const rings = [[-1,-.08],[1,-.08],[1,.18],[.89,.64],[.57,.92],[0,1],[-.57,.92],[-.89,.64],[-1,.18]];
const colors = ['#758291','#a0b0bb','#d1dce2','#edf2f5','#f9fcff','#e8eef2','#dce5eb','#bfccd6','#9faeb8'];
export const faces = [];
let carIndex = 0;
const quad = (points, color, bias=0) => faces.push({points,color,bias,carIndex});
const section = ([x,w,h], ring) => [x, rings[ring][0]*w, 3+rings[ring][1]*h];
function shell(stations) {
  for (let i=0;i<stations.length-1;i++) for (let j=0;j<rings.length;j++) {
    const n=(j+1)%rings.length;
    quad([section(stations[i],j),section(stations[i+1],j),section(stations[i+1],n),section(stations[i],n)],colors[j]);
  }
  for (const station of [stations[0],stations.at(-1)]) quad(rings.map((_,i)=>section(station,i)), '#aeb9c0');
}
function sideRect(x,w,side,y,z,h,color) {
  const b=1.0*side;
  quad([[x,y,z],[x+w,y,z],[x+w,y-b*.10,z+h],[x,y-b*.10,z+h]],color,.05);
}
const cars=8, length=32, stride=34;
for(let c=0;c<cars;c++){
  carIndex=c;
  const a=-c*stride, b=a-length;
  const nose=c===0, tail=c===cars-1;
  const wide=[b,6,9], last=[a,6,9];
  shell(nose?[wide,[a-15,6,9],[a-11,5.8,8.6],[a-7,5,6.4],[a-3,3.6,4.4],[a,.7,1.7]]:
    tail?[[b,.7,1.7],[b+3,3.6,4.4],[b+7,5,6.4],[b+11,5.8,8.6],[b+15,6,9],last]:[wide,last]);
  if(c<cars-1) shell([[b-2.06,5.72,8.7],[b+.06,5.72,8.7]]);
  for(const side of [-1,1]){
    const start=tail?b+16:b+1, end=nose?a-16:a-1;
    sideRect(start,end-start,side,side*6.12,4.25,.65,'#23557e');
    sideRect(start+.65,2.55,side,side*5.85,6.3,3.25,'#50616f');
    for(let j=start+4;j+2.7<end;j+=3.7) {
      sideRect(j,2.7,side,side*5.96,6.9,2.14,'#253c4b');
      sideRect(j+.22,2.21,side,side*5.97,8.64,.34,'#638392');
    }
    for (const xx of [b+8,a-8]) if((!nose||xx<a-14)&&(!tail||xx>b+14)) sideRect(xx-2.5,5,side,side*4.35,.12,2.25,'#26323b');
  }
}
for (const dir of [1,-1]){
  carIndex=dir===1?0:cars-1;
  const tip=dir===1?0:-(cars-1)*(length+2)-length;
  const p=(x,y,z)=>[tip+dir*x,y,z];
  quad([p(-12,-3.5,11.3),p(-12,3.5,11.3),p(-6,2.8,9.1),p(-6,-2.8,9.1)],'#203847',.2);
  quad([p(-11,-3.2,11.18),p(-11,3.2,11.18),p(-9,3,10.47),p(-9,-3,10.47)],'#446174',.25);
  for (const side of [-1,1]) quad([p(-3,side*2.5,6.8),p(-3,side*3.5,6.25),p(-.7,side*1.5,4.8),p(-.7,side*.8,5.2)],dir===1?'#fff6ce':'#db5752',.3);
}
