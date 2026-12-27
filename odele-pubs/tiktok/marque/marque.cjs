// Vidéo de marque ODELE. node marque.cjs planche | node marque.cjs video
const {chromium}=require('playwright'),fs=require('fs'),{execFileSync:x}=require('child_process');process.chdir(__dirname);
const FPS=30,L=12.73,mode=process.argv[2];
const b64=(f,m)=>`data:${m};base64,${fs.readFileSync(f).toString('base64')}`;
const im=Object.fromEntries(fs.readdirSync('img').map(f=>[f.slice(0,-4),b64('img/'+f,'image/png')]));
const S=[ // début, fond, encre, textes [t, titre, ligne, accroche?], objets
 {t:0,bg:'#F6BFC0',ink:'#6E0F16',tx:[[0,'« Il vient d’où, ton sac ? »','',1],[1.27,'Orvane','Avec son portefeuille assorti, 99,90 €']]},
 {t:2.81,bg:'#AFC6DE',ink:'#17304F',tx:[[2.81,'Hivéa','Sac à main effet daim, 69,90 €']]},
 {t:4.34,bg:'#F3B173',ink:'#5A230B',tx:[[4.34,'Journelle','Besace souple effet daim, 49,90 €']]},
 {t:5.88,bg:'#F2D879',ink:'#3F2F08',tx:[[5.88,'Brève','Petit portefeuille, 32,90 €']]},
 {t:7.42,bg:'#CDBDEB',ink:'#38215F',tx:[[7.42,'Ormée','Coque à bandoulière, 28,98 €']]},
 {t:8.96,bg:'#F8A9BC',ink:'#6B0F2C',tx:[[8.96,'Feuillet','Porte-cartes fin, 29,90 €']]},
 {t:10.49,bg:'#F4EFE7',ink:'#5C0F19',tx:[[10.49,'« ODELE. »','Livraison suivie offerte en France']]}];
const page=`<style>@font-face{font-family:B;src:url(${b64('../../fonts/BodoniModa-normal-400.woff2','font/woff2')})}@font-face{font-family:BI;src:url(${b64('../../fonts/BodoniModa-italic-400.woff2','font/woff2')})}@font-face{font-family:I;font-weight:400 800;src:url(${b64('../../fonts/Inter-normal-400.woff2','font/woff2')})}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;position:relative}.s{position:absolute;inset:0;overflow:hidden}
.x{position:absolute;left:60px;right:60px;top:170px;height:420px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:18px}
.n{font:260px/.95 BI;letter-spacing:-.03em;white-space:nowrap}.n.f{font-size:196px}.n{font-size:248px}.h{font:148px/1 B;letter-spacing:-.025em;text-wrap:balance}.l{font:650 46px/1.2 I}
img{position:absolute;left:0;top:0;will-change:transform}.b{position:absolute;left:50%;top:1505px;transform:translateX(-50%);background:#5C0F19;color:#fff;font:700 46px/1 I;padding:28px 48px;border-radius:99px;white-space:nowrap}</style>`+
S.map((s,i)=>`<div class=s id=s${i} style="background:${s.bg};color:${s.ink}">${s.tx.map((t,j)=>`<div class=x id=x${i}_${j}><div class="${t[3]?'h':i==6?'n f':'n'}">${t[1]}</div>${t[2]?`<div class=l>${t[2]}</div>`:''}</div>`).join('')}<div class=o></div>${i==6?'<div class=b>Lien en bio</div>':''}</div>`).join('');
const client=(S,im)=>{
 const $=q=>document.querySelector(q),cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),eo=u=>1-Math.pow(1-cl(u),3),back=u=>{u=cl(u);const c=1.5;return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2)};
 const els={};const add=(i,k,src,w)=>{const e=new Image();e.src=im[src];e.style.width=w+'px';$('#s'+i+' .o').append(e);els[k]={e,w};return e.decode().then(()=>{els[k].h=w*e.naturalHeight/e.naturalWidth})};
 // cx,cy = centre ; ox,oy = pivot relatif
 const put=(k,cx,cy,r=0,sc=1,op=1,ox=.5,oy=.5)=>{const o=els[k];o.e.style.opacity=op;o.e.style.transformOrigin=`${ox*100}% ${oy*100}%`;o.e.style.transform=`translate(${cx-o.w/2}px,${cy-o.h/2}px) rotate(${r}deg) scale(${sc})`};
 const swing=(u,a)=>a*Math.exp(-2.6*u)*Math.cos(8.2*u);
 window.ready=Promise.all([add(0,'orv','croco-rouge',850),
  add(1,'hg','heloise-grisbleu',960),add(1,'hc','heloise-chocolat',960),add(2,'jc','besace-cognac',960),add(2,'jn','besace-chocolat',945),
  add(3,'b0','small-orange',760),add(3,'b1','small-gris',760),add(3,'b2','small-noir',760),
  add(4,'c0','coque-vert',400),add(4,'c1','coque-noir',580),add(4,'c2','coque-violet',460),add(4,'c3','coque-rose',545),add(4,'c4','coque-bordeaux',430),
  add(5,'f0','lise-noir',760),add(5,'f1','lise-rose',760),add(5,'f2','lise-rouge',760),
  add(6,'zh','heloise-grisbleu',560),add(6,'zj','besace-cognac',560),add(6,'zc','coque-rose',265),add(6,'zo','croco-rouge',600),add(6,'zb','small-orange',360),add(6,'zf','lise-noir',360)]).then(()=>document.fonts.ready);
 window.draw=t=>{
  S.forEach((s,i)=>{const e=$('#s'+i),n=S[i+1],on=t>=s.t-1e-6&&(!n||t<n.t+.26);e.style.visibility=on?'visible':'hidden';if(!on)return;
   const u=i?eo((t-s.t)/.24):1;const c=100*(1-u);e.style.clipPath=u>=1?'none':[`inset(${c}% 0 0 0)`,`inset(0 0 0 ${c}%)`,`inset(0 ${c}% 0 0)`][i%3];
   s.tx.forEach((x,j)=>{const nx=s.tx[j+1],v=t>=x[0]-1e-6&&(!nx||t<nx[0]);const d=$(`#x${i}_${j}`);d.style.visibility=v?'visible':'hidden';const k=x[0]?back((t-x[0])/.3):1;d.style.transform=`scale(${.7+.3*k})`})});
  let u=t;{const z=eo((t-1.27)/.5),b=t<1.27?swing(u,4):swing(t-1.27,-5);put('orv',540,1105+10*z,b,1+.05*u/2.8+.05*z,1,.5,.02)}
  const bag=(a,b,t0,t1,y)=>{let u=t-t0,d=1-eo(u/.34);const f=(t-t1)/.2;put(a,540,y-1300*d,swing(Math.max(0,u-.12),9),1+.03*u,t<t1?1:0,.5,.02);put(b,540,y,t>=t1?swing(t-t1,-8):0,(t>=t1?.9+.1*back(f):1)+.02*(t-t1),t>=t1?1:0,.5,.02)};
  bag('hg','hc',2.81,3.83,1110);bag('jc','jn',4.34,5.37,1080);
  [['b0',5.88],['b1',6.39],['b2',6.90]].forEach(([k,s],i)=>{const u=back((t-s)/.32),yy=[900,1140,1380][i];put(k,540+(i%2?1:-1)*(1-u)*1000+[-90,90,-40][i],yy,[-5,4,-3][i]+(1-u)*22*(i%2?1:-1),.86+.02*(t-s),t>=s?1:0)});
  [0,4,1,3,2].forEach((n,o)=>{const s=7.42+o*.1,u=back((t-s)/.4),w=.04*Math.sin((t-7.4)*3+n);const p=n-2;put('c'+n,540+p*160*u,1130+Math.abs(p)*38+(1-u)*900,p*7*u+w*30,n==2?1:.88,t>=s?1:0);els['c'+n].e.style.zIndex=5-Math.abs(p)});
  [['f0',8.96,-1],['f1',9.22,0],['f2',9.47,1]].forEach(([k,s,p])=>{const u=back((t-s)/.34);put(k,540+p*50+(1-u)*900,1125+p*215,p*9-2+(1-u)*50,.98+.02*(t-s),t>=s?1:0)});
  [['zh',280,850,-5],['zj',790,840,5],['zc',885,1170,8],['zo',530,1080,0],['zb',235,1285,-6],['zf',800,1330,6]].forEach(([k,X,Y,r],n)=>{const s=10.49+[.1,.17,.28,0,.36,.44][n],u=back((t-s)/.34);put(k,X,Y+6*Math.sin(t*2.4+n),r+(1-u)*14,.3+.7*u+.012*(t-10.5),t>=s?1:0)});
  $('.b').style.opacity=t>=11.27?1:0;$('.b').style.transform=`translateX(-50%) scale(${t>=11.27?.6+.4*back((t-11.27)/.3):1})`;
 };return window.ready};
(async()=>{const b=await chromium.launch();const mk=async()=>{const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('ERR',e.message));await p.setContent(page);await p.evaluate(`(${client})(${JSON.stringify(S)},${JSON.stringify(im)})`);return p};
fs.rmSync('frames',{recursive:true,force:true});fs.mkdirSync('frames');fs.mkdirSync('../out',{recursive:true});
if(mode==='planche'){const p=await mk();console.log('débordements',await p.evaluate(()=>[...document.querySelectorAll('.n,.h,.l')].filter(e=>e.scrollWidth>962||e.getBoundingClientRect().width>962).map(e=>e.textContent+' '+e.scrollWidth)));
const T=[0,.7,2,2.92,3.3,4.2,4.45,5.1,5.7,6.2,7.2,7.55,8.5,9.3,10.3,10.6,11,12.3];for(const[i,t]of T.entries()){await p.evaluate(t=>draw(t),t);await p.screenshot({path:`frames/${i}.png`})}
x('ffmpeg',['-y','-loglevel','error','-i','frames/%d.png','-vf','scale=250:-1,tile=6x3:padding=6:color=white','-frames:v','1','planche-marque.png'])}
else{const n=Math.floor(L*FPS),W=4;await Promise.all([...Array(W).keys()].map(async w=>{const p=await mk();for(let f=w;f<n;f+=W){await p.evaluate(t=>draw(t),f/FPS);await p.screenshot({path:`frames/${String(f).padStart(4,'0')}.jpg`,type:'jpeg',quality:94})}}));
x('ffmpeg',['-y','-loglevel','error','-framerate','30','-i','frames/%04d.jpg','-i','../son.m4a','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','medium','-c:a','aac','-b:a','160k','-af','afade=t=out:st=12.2:d=0.5','-t',(n/FPS).toFixed(3),'-movflags','+faststart','../out/8-marque-odele.mp4'])}
fs.rmSync('frames',{recursive:true,force:true});await b.close()})()
