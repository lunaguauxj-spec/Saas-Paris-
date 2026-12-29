// Le décor change de style, le sac reste la vraie photo détourée.
const W=1080,H=1920,TAU=Math.PI*2;
const rnd=s=>{let a=s*7919+13|0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}};
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),eo=u=>1-Math.pow(1-cl(u),3),back=u=>{u=cl(u);const c=1.6;return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2)};
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const NOMS=['Briques','Pâte à modeler','Manga','Néon','Papier découpé','Pixel','Broderie','Vitrail'];
const GY=1330;
const R=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const disc=(x,y,r,n=44)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i/n*TAU),y+r*Math.sin(i/n*TAU)]);
// ville : mêmes formes pour tous les styles
const VILLE=(()=>{const o=[],r=rnd(4);
 for(let x=-300;x<2300;){const w=130+r()*120,h=330+r()*190;o.push({k:'far',d:.25,p:[[x,GY],[x,GY-h],[x+18,GY-h-60],[x+w-18,GY-h-60],[x+w,GY-h],[x+w,GY]]});x+=w+6}
 for(let x=-400;x<3000;){const w=270+r()*90,h=430+r()*170,y=GY-h;
  o.push({k:'wall',d:.6,p:R(x,y,w,h)},{k:'roof',d:.6,p:[[x-14,y],[x+24,y-120],[x+w-24,y-120],[x+w+14,y]]});
  o.push({k:'chim',d:.6,p:R(x+50+r()*60,y-185,44,66)});
  const n=3,sw=w/n;for(let i=0;i<n;i++){o.push({k:'win',d:.6,p:[[x+sw*i+sw*.3,y-22],[x+sw*i+sw*.3,y-80],[x+sw*i+sw*.5,y-98],[x+sw*i+sw*.7,y-80],[x+sw*i+sw*.7,y-22]]});for(let j=0;j<Math.floor(h/150);j++)o.push({k:'win',d:.6,p:R(x+sw*i+sw*.26,y+42+j*150,sw*.48,88)})}
  o.push({k:'door',d:.6,p:R(x-6,GY-26,w+12,26)});x+=w+26}
 for(const x of [40,900,1760]){o.push({k:'lamp',d:1.1,p:R(x-9,GY-560,18,600)},{k:'lamp',d:1.1,p:R(x-26,GY+10,52,36)},{k:'glow',d:1.1,p:[[x-34,GY-660],[x+34,GY-660],[x+22,GY-566],[x-22,GY-566]]},{k:'lamp',d:1.1,p:[[x-44,GY-658],[x,GY-712],[x+44,GY-658]]})}
 return o})();
const TOUR=(x,b,s)=>{const q=[[150,0],[92,-260],[52,-430],[22,-760],[8,-900],[0,-960]];return[...q.map(([a,y])=>[x-a*s,b+y*s]),...q.slice(0,-1).reverse().map(([a,y])=>[x+a*s,b+y*s]),[x+86*s,b],[x+62*s,b-120*s],[x,b-168*s],[x-62*s,b-120*s],[x-86*s,b]]};
function formes(t){const s=t*150,o=[{k:'disc',p:disc(800-s*.03,640,150)},{k:'tour',p:TOUR(300-s*.12,GY,.98)}];
 for(const f of VILLE){const dx=-s*f.d;if(f.p[0][0]+dx>1500||f.p[0][0]+dx<-800)continue;o.push({k:f.k,p:f.p.map(([x,y])=>[x+dx,y])})}
 const g=o.findIndex(f=>f.k=='lamp');o.splice(g,0,{k:'sol',p:R(-20,GY,W+40,H-GY+20)},{k:'trottoir',p:R(-20,GY+150,W+40,34)});return o}
const tr=(g,p)=>{g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()};
const grain=(()=>{const c=cv(540,960),g=c.getContext('2d'),d=g.createImageData(540,960),r=rnd(9);for(let i=0;i<d.data.length;i+=4){const v=r()*255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255}g.putImageData(d,0,0);return c})();
const gr=(g,a,m='overlay',dx=0)=>{g.save();g.globalAlpha=a;g.globalCompositeOperation=m;g.drawImage(grain,-dx,-dx,W+200,H+200);g.restore()};
const motif=(w,h,f)=>{const c=cv(w,h);f(c.getContext('2d'));return c};
const plat=(g,t,ciel,C)=>{g.fillStyle=ciel;g.fillRect(0,0,W,H);for(const f of formes(t)){if(!C[f.k])continue;g.fillStyle=C[f.k];tr(g,f.p);g.fill()}};
const S=[
 g0=>{}, // remplis plus bas
];
S[0]=(g,t)=>{const C={disc:'#FFE3A3',tour:'#E59A8C',far:'#F0B7A4',wall:'#FBEBD8',roof:'#5D7C99',chim:'#C9583F',win:'#8FB0C6',door:'#D9654B',sol:'#2F5D62',trottoir:'#F6D9B8',lamp:'#22393F',glow:'#FFD36B'};
 g.fillStyle='#F7CDB9';g.fillRect(0,0,W,H);g.save();for(const f of formes(t)){const m=f.k=='win'?.35:1;g.shadowColor='rgba(70,30,30,.42)';g.shadowBlur=16*m;g.shadowOffsetX=7*m;g.shadowOffsetY=9*m;g.fillStyle=C[f.k];tr(g,f.p);g.fill()}
 g.fillStyle='#FFF7EC';for(const[x,y,z]of[[200,560,1],[960,860,.7]]){const X=x+18*Math.sin(t*2+x);g.beginPath();g.arc(X,y,52*z,0,TAU);g.arc(X+62*z,y-22*z,66*z,0,TAU);g.arc(X+136*z,y,48*z,0,TAU);g.fill()}g.restore();gr(g,.22)};
const pts=(s,r,c)=>motif(s,s,g=>{g.fillStyle='#fff';g.fillRect(0,0,s,s);g.fillStyle=c;for(const[x,y]of[[0,0],[s,0],[0,s],[s,s],[s/2,s/2]]){g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}});
const T1=pts(16,3,'#111'),T2=pts(14,5,'#111');
S[1]=(g,t)=>{g.fillStyle='#fff';g.fillRect(0,0,W,H);const r=rnd(20+Math.floor(t*12));g.fillStyle='#111';for(let i=0;i<120;i++){const a=r()*TAU,w=.004+r()*.012,d=430+r()*330;g.beginPath();g.moveTo(540+d*Math.cos(a),900+d*Math.sin(a));g.lineTo(540+2000*Math.cos(a-w),900+2000*Math.sin(a-w));g.lineTo(540+2000*Math.cos(a+w),900+2000*Math.sin(a+w));g.fill()}
 const F={disc:'#D3131D',tour:g.createPattern(T1,'repeat'),far:g.createPattern(T2,'repeat'),wall:'#fff',roof:'#111',chim:'#fff',win:'#111',door:'#111',sol:'#fff',trottoir:'#111',lamp:'#111',glow:'#fff'};
 g.lineWidth=6;g.strokeStyle='#111';g.lineJoin='round';for(const f of formes(t)){g.fillStyle=F[f.k];tr(g,f.p);g.fill();if(f.k=='win'&&f.p.length==5){g.strokeStyle='#fff';g.lineWidth=4;g.stroke();g.strokeStyle='#111';g.lineWidth=6}else if(f.k!='disc')g.stroke()}
 g.lineWidth=4;for(let i=0;i<26;i++){const y=GY+200+i*20;g.beginPath();g.moveTo(r()*400-100,y);g.lineTo(700+r()*500,y);g.stroke()}};
S[2]=(g,t)=>{const b=g.createLinearGradient(0,0,0,GY);b.addColorStop(0,'#070318');b.addColorStop(.6,'#2A0B57');b.addColorStop(1,'#8A1A86');g.fillStyle=b;g.fillRect(0,0,W,H);
 const C={tour:'#36F1FF',far:'#7B4DFF',wall:'#FF3EC8',roof:'#36F1FF',win:'#FFE45E',lamp:'#36F1FF',glow:'#FFE45E',chim:'#FF3EC8'};g.lineJoin='round';
 for(const f of formes(t)){if(f.k=='disc'){g.save();tr(g,f.p);g.clip();const d=g.createLinearGradient(0,490,0,790);d.addColorStop(0,'#FFE45E');d.addColorStop(1,'#FF2E93');g.fillStyle=d;for(let i=0;i<9;i++)g.fillRect(500,480+i*36,700,36-i*2.8);g.restore();continue}
  if(f.k=='sol'){g.fillStyle='#0A0422';tr(g,f.p);g.fill();g.save();g.shadowColor='#FF3EC8';g.shadowBlur=16;g.strokeStyle='#FF3EC8';g.lineWidth=3;for(let i=-14;i<15;i++){g.beginPath();g.moveTo(540+i*60-(t*150%60),GY);g.lineTo(540+(i*60-(t*150%60))*6,H);g.stroke()}for(let i=0;i<10;i++){const y=GY+Math.pow(i/9,2.1)*(H-GY);g.beginPath();g.moveTo(0,y);g.lineTo(W,y);g.stroke()}g.restore();continue}
  if(!C[f.k])continue;g.save();tr(g,f.p);if(f.k!='win'&&f.k!='glow'){g.fillStyle='#12062F';g.fill()}g.shadowColor=C[f.k];g.shadowBlur=f.k=='win'?10:22;g.strokeStyle=C[f.k];g.lineWidth=f.k=='win'?3:5;g.stroke();if(f.k=='glow'){g.fillStyle=C.glow;g.fill()}g.restore()}};
const PX=[108,192],px=cv(...PX),pg=px.getContext('2d',{willReadFrequently:true});
const PAL=['#1B1B3A','#3A2E6B','#6A4C93','#F25F5C','#FF9F5A','#FFD166','#FFF1C1','#2EC4B6','#17726D','#0B2B33','#8ECAE6','#C8553D'].map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)));
S[3]=(g,t)=>{pg.setTransform(.1,0,0,.1,0,0);plat(pg,Math.round(t*12)/12,'#FF9F5A',{disc:'#FFF1C1',tour:'#6A4C93',far:'#F25F5C',wall:'#8ECAE6',roof:'#3A2E6B',chim:'#C8553D',win:'#FFD166',door:'#17726D',sol:'#17726D',trottoir:'#2EC4B6',lamp:'#1B1B3A',glow:'#FFF1C1'});
 const d=pg.getImageData(0,0,...PX),a=d.data,B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];for(let y=0;y<192;y++)for(let x=0;x<108;x++){const i=(y*108+x)*4;let c=[a[i],a[i+1],a[i+2]];if(c[0]==255&&c[1]==159){const v=(y-14)/72+(B[(y%4)*4+x%4]/16-.5)*.5;c=v<.35?PAL[2]:v<.75?PAL[3]:PAL[4]}let m=1e9,k;for(const p of PAL){const e=(p[0]-c[0])**2+(p[1]-c[1])**2+(p[2]-c[2])**2;if(e<m){m=e;k=p}}a[i]=k[0];a[i+1]=k[1];a[i+2]=k[2]}
 pg.putImageData(d,0,0);g.imageSmoothingEnabled=false;g.drawImage(px,0,0,W,H);g.imageSmoothingEnabled=true};
const trem=(g,p,r,a)=>{g.beginPath();const n=p.length;for(let i=0;i<=n;i++){const[x0,y0]=p[i%n],[x1,y1]=p[(i+1)%n];if(!i)g.moveTo(x0+(r()-.5)*a,y0+(r()-.5)*a);if(i<n){const l=Math.hypot(x1-x0,y1-y0),m=Math.max(1,Math.round(l/90));for(let j=1;j<=m;j++)g.lineTo(x0+(x1-x0)*j/m+(r()-.5)*a,y0+(y1-y0)*j/m+(r()-.5)*a)}}};
S[4]=(g,t)=>{g.fillStyle='#FBF7EA';g.fillRect(0,0,W,H);g.strokeStyle='#BFD3E6';g.lineWidth=2;for(let i=0;i<W;i+=54){g.beginPath();g.moveTo(i,0);g.lineTo(i,H);g.stroke()}for(let i=0;i<H;i+=54){g.beginPath();g.moveTo(0,i);g.lineTo(W,i);g.stroke()}
 const r=rnd(50+Math.floor(t*8));g.lineJoin='round';for(const f of formes(t)){const c=f.k=='disc'?'#E0662F':'#23408E';if(f.k!='disc'&&f.k!='tour'&&f.k!='win'){g.fillStyle='#FBF7EA';tr(g,f.p);g.fill()}
  if(['roof','win','disc','lamp','trottoir'].includes(f.k)){g.save();tr(g,f.p);g.clip();g.strokeStyle=c;g.globalAlpha=.6;g.lineWidth=3;const xs=f.p.map(p=>p[0]),ys=f.p.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);for(let x=x0-(y1-y0);x<x1;x+=13){g.beginPath();g.moveTo(x+r()*4,y1);g.lineTo(x+(y1-y0)+r()*4,y0);g.stroke()}g.restore()}
  g.strokeStyle=c;g.lineWidth=f.k=='win'?3:4.5;for(let i=0;i<(f.k=='win'?1:2);i++){trem(g,f.p,r,7);g.stroke()}}};
const fil=(c1,c2)=>motif(18,18,g=>{g.fillStyle=c1;g.fillRect(0,0,18,18);g.strokeStyle=c2;g.lineWidth=2;for(let i=-18;i<36;i+=6){g.beginPath();g.moveTo(i,18);g.lineTo(i+18,0);g.stroke()}});
const FIL={disc:['#F4B942','#C98A17'],tour:['#D98E9B','#B4606F'],far:['#4F78A8','#38597F'],wall:['#F3E4CC','#D2BC98'],roof:['#C2413B','#8F2723'],chim:['#E58A4E','#B8622B'],win:['#2F4B73','#1E3352'],door:['#5B9279','#3F6B57'],sol:['#5B9279','#3F6B57'],trottoir:['#F4B942','#C98A17'],lamp:['#F3E4CC','#CDB48C'],glow:['#FFE08A','#D9A92E']};for(const k in FIL)FIL[k]=[fil(...FIL[k]),...FIL[k]];
const LIN=motif(8,8,g=>{g.fillStyle='#1D2F4E';g.fillRect(0,0,8,8);g.fillStyle='#2B4269';g.fillRect(0,0,4,4);g.fillRect(4,4,4,4);g.fillStyle='#172640';g.fillRect(0,7,8,1);g.fillRect(7,0,1,8)});
S[5]=(g,t)=>{g.fillStyle=g.createPattern(LIN,'repeat');g.fillRect(0,0,W,H);for(const f of formes(t)){g.save();g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=5;g.shadowOffsetY=4;const pt=g.createPattern(FIL[f.k][0],'repeat');pt.setTransform(new DOMMatrix().translate(f.p[0][0],f.p[0][1]));g.fillStyle=pt;tr(g,f.p);g.fill();g.lineWidth=f.k=='win'?6:9;g.lineCap='round';g.setLineDash(f.k=='win'?[9,8]:[15,12]);g.strokeStyle=FIL[f.k][1];g.stroke();g.restore()}
 g.save();g.strokeStyle='#F3E4CC';g.lineWidth=5;g.lineCap='round';const r=rnd(3);for(let i=0;i<26;i++){const x=r()*W,y=480+r()*420;for(let a=0;a<3;a++){const q=a*Math.PI/3;g.beginPath();g.moveTo(x-11*Math.cos(q),y-11*Math.sin(q));g.lineTo(x+11*Math.cos(q),y+11*Math.sin(q));g.stroke()}}g.restore()};
S[6]=(g,t)=>{const q=Math.floor(t*14),r=rnd(q+300),j=(r()-.5)*5;g.save();g.translate(0,j);plat(g,q/14,'#B9AB8C',{disc:'#EDE2C6',tour:'#8B7D61',far:'#9B8D6F',wall:'#6F634B',roof:'#3B3325',chim:'#4A4130',win:'#D9CBA6',door:'#2E271B',sol:'#2B2418',trottoir:'#5C513B',lamp:'#17130C',glow:'#FFF6DC'});g.restore();
 const v=g.createRadialGradient(540,960,480,540,960,1150);v.addColorStop(0,'rgba(20,14,6,0)');v.addColorStop(1,'rgba(20,14,6,.9)');g.fillStyle=v;g.fillRect(0,0,W,H);g.strokeStyle='rgba(255,246,220,.5)';g.lineWidth=2;for(let i=0;i<4;i++){const x=r()*W;g.beginPath();g.moveTo(x,0);g.lineTo(x+(r()-.5)*30,H);g.stroke()}g.fillStyle='rgba(15,10,5,.7)';for(let i=0;i<14;i++){g.beginPath();g.arc(r()*W,r()*H,2+r()*6,0,TAU);g.fill()}
 g.fillStyle=`rgba(255,240,200,${r()*.09})`;g.fillRect(0,0,W,H);gr(g,.4,'overlay',r()*190);
 for(const x of[0,W-54]){g.fillStyle='#0F0B06';g.fillRect(x,0,54,H);g.fillStyle='#CDBF9E';for(let y=-90+(q*37%90);y<H;y+=90){g.beginPath();g.roundRect(x+13,y,28,46,7);g.fill()}}};
// vitrail : cellules fixes, couleur prise dans le décor
const VW=540,VH=960,VC=(()=>{const st=25,nx=Math.ceil(VW/st)+2,ny=Math.ceil(VH/st)+2,r=rnd(77),c=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)c.push([(i-1+.12+r()*.76)*st,(j-1+.12+r()*.76)*st,r()]);
 const id=new Uint16Array(VW*VH),ed=new Float32Array(VW*VH);for(let y=0;y<VH;y++)for(let x=0;x<VW;x++){const ci=Math.floor(x/st)+1,cj=Math.floor(y/st)+1;let a=1e9,b=1e9,k=0,k2=0;for(let j=-2;j<3;j++)for(let i=-2;i<3;i++){const I=ci+i,J=cj+j;if(I<0||J<0||I>=nx||J>=ny)continue;const n=J*nx+I,d=Math.hypot(c[n][0]-x,c[n][1]-y);if(d<a){b=a;k2=k;a=d;k=n}else if(d<b){b=d;k2=n}}id[y*VW+x]=k;ed[y*VW+x]=(b*b-a*a)/(2*Math.hypot(c[k][0]-c[k2][0],c[k][1]-c[k2][1])||1)}return{c,id,ed}})();
const vb=cv(VW,VH),vbg=vb.getContext('2d',{willReadFrequently:true}),vo=cv(VW,VH),vog=vo.getContext('2d');
S[7]=(g,t)=>{vbg.setTransform(.5,0,0,.5,0,0);plat(vbg,t,'#1C49A8',{disc:'#FFC933',tour:'#F08A24',far:'#5A2A9A',wall:'#17907F',roof:'#C81E3A',chim:'#F08A24',win:'#FFD95A',door:'#0E5E54',sol:'#2B1F78',trottoir:'#E7A01F',lamp:'#6B1130',glow:'#FFF0A8'});
 const s=vbg.getImageData(0,0,VW,VH).data,o=vog.createImageData(VW,VH),d=o.data,K=VC.c.map(([x,y,v])=>{const X=cl(Math.round(x),0,VW-1),Y=cl(Math.round(y),0,VH-1),i=(Y*VW+X)*4,L=.72+.5*v+.42*Math.exp(-Math.hypot(x-400,y-320)/190)+.08*Math.sin(t*5+v*20);return[s[i]*L+12,s[i+1]*L+12,s[i+2]*L+12]});
 for(let i=0;i<VW*VH;i++){const e=VC.ed[i],k=K[VC.id[i]],m=cl((e-1.1)/1),h=e<3.4&&e>2.1?1.16:1;d[i*4]=10+(k[0]*h-10)*m;d[i*4+1]=9+(k[1]*h-9)*m;d[i*4+2]=14+(k[2]*h-14)*m;d[i*4+3]=255}vog.putImageData(o,0,0);g.drawImage(vo,0,0,W,H)};
let SAC;
const br=cv(54,96),bg=br.getContext('2d',{willReadFrequently:true});
function briques(g,t){bg.setTransform(.05,0,0,.05,0,0);plat(bg,Math.round(t*8)/8,'#6EC1E8',{disc:'#FFD83A',tour:'#A9B4BC',far:'#4C8FC0',wall:'#F4E3BE',roof:'#3A5A78',chim:'#D9622B',win:'#2D7FB8',door:'#8A5A35',sol:'#3E9B4F',trottoir:'#C9CED2',lamp:'#22282E',glow:'#FFE98A'});const a=bg.getImageData(0,0,54,96).data;
 for(let y=0;y<96;y++)for(let x=0;x<54;x++){const i=(y*54+x)*4,c=[0,1,2].map(k=>Math.round(a[i+k]/14)*14),X=x*20,Y=y*20,m=q=>`rgb(${c.map(v=>cl(v*q,0,255)|0)})`;g.fillStyle=m(.74);g.fillRect(X,Y,20,20);g.fillStyle=m(1);g.fillRect(X,Y,18.6,18.6);g.fillStyle=m(.7);g.beginPath();g.arc(X+10.6,Y+11.4,6.4,0,TAU);g.fill();g.fillStyle=m(1.2);g.beginPath();g.arc(X+9.2,Y+8.8,6.3,0,TAU);g.fill();g.fillStyle=m(1.06);g.beginPath();g.arc(X+9.6,Y+9.5,5.7,0,TAU);g.fill()}}
function pate(g,t){const C={disc:'#FFD45C',tour:'#E8A0B8',far:'#A9C6E8',wall:'#FFE2B8',roof:'#6C8FD0',chim:'#F0824F',win:'#7DB7E0',door:'#C77F54',sol:'#7CC08A',trottoir:'#F4C9A2',lamp:'#56507E',glow:'#FFF0A0'};const b=g.createLinearGradient(0,0,0,GY);b.addColorStop(0,'#8FD0EC');b.addColorStop(1,'#D9F0F2');g.fillStyle=b;g.fillRect(0,0,W,H);g.lineJoin='round';
 const L=formes(t);for(const[x,y,z]of[[170,560,1.1],[930,800,.8]]){const X=x+14*Math.sin(t*2+x);L.splice(1,0,...[[0,0,54],[62,-24,70],[134,0,50]].map(([a,q,r])=>({k:'nu',p:disc(X+a*z,y+q*z,r*z)})))}C.nu='#FFFFFF';
 for(const f of L){const e=f.k=='win'?8:f.k=='sol'?2:20;g.save();g.shadowColor='rgba(40,40,80,.35)';g.shadowBlur=14;g.shadowOffsetX=8;g.shadowOffsetY=10;g.fillStyle=g.strokeStyle=C[f.k];g.lineWidth=e;tr(g,f.p);g.stroke();g.shadowColor='transparent';g.fill();g.restore();
  g.save();tr(g,f.p);g.clip();g.lineWidth=e*.9;g.filter='blur(5px)';g.strokeStyle='rgba(255,255,255,.6)';g.translate(5,6);tr(g,f.p);g.stroke();g.strokeStyle='rgba(60,30,70,.3)';g.translate(-11,-13);tr(g,f.p);g.stroke();g.restore()}}
S.splice(0,8,briques,pate,S[1],S[2],S[0],S[3],S[5],S[7]);
const AU={2:'#FFFFFF',4:'#FFF7EC'};
function sac(g,t,u,m,x=540,by=1440,w=740){const z=w/740,h=w*725/662,sw=5*Math.exp(-3.4*u)*Math.cos(10*u),up=70*Math.exp(-5*u)*Math.abs(Math.cos(9*u))*z;
 g.save();g.fillStyle=m==3?'rgba(255,62,200,.5)':'rgba(10,5,5,.42)';g.filter=`blur(${16*z}px)`;g.beginPath();g.ellipse(x+10,by-8,w*.46,w*.045,0,0,TAU);g.fill();g.filter='none';g.translate(x,by-up);
 if(m<2){const T=1080/1.0811*z,a=-.62+.95*eo(cl(u/1.0))+.05*Math.sin(t*3),im=rendu3(m,m?a*.8:a);g.drawImage(im,-T/2,-h/2-T/2,T,T)}
 else{g.rotate(sw*Math.PI/180);if(AU[m])g.drawImage(contour(AU[m]),-w/2-60*z,-h-60*z,w+120*z,h+120*z);g.drawImage(SACS[m]||SAC,-w/2,-h,w,h)}
 g.restore()}
const CT={};function contour(c){if(CT[c])return CT[c];const h=740*725/662,o=cv(860,Math.round(h+120)),q=o.getContext('2d');for(let i=0;i<40;i++)q.drawImage(SAC,60+11*Math.cos(i/40*TAU),60+11*Math.sin(i/40*TAU),740,h);q.globalCompositeOperation='source-in';q.fillStyle=c;q.fillRect(0,0,860,h+120);return CT[c]=o}
const ENC=[['#FFD83A','#1B2A3A'],['#6C5FC7','#fff'],['#D3131D','#fff'],['#36F1FF','#0A0422'],['#FFF7EC','#5C0F19'],['#1B1B3A','#FFF1C1'],['#F3E4CC','#8F2723'],['#FFC933','#1a1030']];
function eti(g,m,u){g.save();g.font='700 58px Inter';const s=NOMS[m],w=g.measureText(s).width,T=w+190;g.translate(540,300);const k=.7+.3*back(u/.22);g.scale(k,k);g.fillStyle=ENC[m][0];g.beginPath();g.roundRect(-T/2,-62,T,124,62);g.fill();g.fillStyle=ENC[m][1];g.beginPath();g.arc(-T/2+66,0,44,0,TAU);g.fill();g.fillStyle=ENC[m][0];g.textAlign='center';g.textBaseline='middle';g.fillText(m+1,-T/2+66,4);g.fillStyle=ENC[m][1];g.textAlign='left';g.fillText(s,-T/2+130,4);g.restore()}
const ligne=(g,s,x,y,f,c,a='center')=>{g.font=f;g.fillStyle=c;g.textAlign=a;g.textBaseline='alphabetic';g.fillText(s,x,y)};
const B0=1.27,PAS=1.025,FIN=B0+8*PAS,ACC=[[0,0],[.51,2],[.76,3],[1.02,7]];
const tmp=cv(W,H),tg=tmp.getContext('2d');let VIG=null;
function monde(g,m,t){g.save();S[m](g,t);g.restore()}
window.dessine=(g,t)=>{
 if(t<B0){let i=0;while(ACC[i+1]&&t>=ACC[i+1][0]-1e-6)i++;monde(g,ACC[i][1],t);sac(g,t,i?t-ACC[i][0]:t+.12,ACC[i][1],540,1460,800);
  g.fillStyle='#5C0F19';g.fillRect(0,150,W,370);ligne(g,'Et si ton sac',540,300,'124px Bodoni','#fff');ligne(g,'changeait de style ?',540,445,'italic 112px BodoniI','#F6BFC0');return}
 if(t<FIN){const m=Math.min(7,Math.floor((t-B0)/PAS+1e-6)),u=t-B0-m*PAS;const pr=m?m-1:ACC[3][1];
  if(u<.2){monde(g,pr,t);const q=eo(u/.2);monde(tg,m,t);g.save();g.beginPath();g.arc(540,1050,60+1300*q,0,TAU);g.clip();g.drawImage(tmp,0,0);g.restore()}else monde(g,m,t);
  sac(g,t,u,m);eti(g,m,u);return}
 if(!VIG){VIG=NOMS.map((_,m)=>{const c=cv(270,400),q=c.getContext('2d');monde(tg,m,B0+m*PAS+.6);sac(tg,0,9,m,540,1400,760);q.drawImage(tmp,0,250,1080,1600,0,0,270,400);return c})}
 const u=t-FIN;g.fillStyle='#F4EFE7';g.fillRect(0,0,W,H);VIG.forEach((c,m)=>{const row=m>>2,x=(m%4)*270,q=eo((u-(m%4)*.04)/.3),y=row?1520+400*(1-q):-400*(1-q);g.drawImage(c,x,y);g.fillStyle='#fff';g.beginPath();const cy=row?y+52:y+350;g.arc(x+48,cy,34,0,TAU);g.fill();g.fillStyle='#5C0F19';g.font='700 44px Inter';g.textAlign='center';g.textBaseline='middle';g.fillText(m+1,x+48,cy+3)});
 ligne(g,'Ton style préféré ?',540,540,'106px Bodoni','#5C0F19');ligne(g,'Commente de 1 à 8',540,622,'600 50px Inter','#5C0F19');
 const k=back((u-.1)/.35);g.save();g.translate(540,1000);g.scale(k,k);g.translate(-540,-1000);sac(g,t,cl(u-.1,0,9),8,540,1250,520);g.restore();
 if(u>1.02){const z=.8+.2*back((u-1.02)/.25);g.save();g.translate(540,1390);g.scale(z,z);ligne(g,'Le vrai : Orvane, 69,90 €',0,0,'italic 80px BodoniI','#5C0F19');ligne(g,'Sac + portefeuille assorti. Lien en bio',0,66,'600 42px Inter','#5C0F19');g.restore()}
};
window.prepare=async src=>{SAC=new Image();SAC.src=src;await SAC.decode();transforme();await Promise.all(['100px Bodoni','italic 100px BodoniI','700 50px Inter'].map(f=>document.fonts.load(f,'é€')))};
