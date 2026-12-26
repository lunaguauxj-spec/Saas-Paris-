// node rendu.cjs planche | node rendu.cjs video
const {chromium}=require('playwright'),fs=require('fs'),{execFileSync:x}=require('child_process');process.chdir(__dirname);
const V=JSON.parse(fs.readFileSync('videos.json')),FPS=30,mode=process.argv[2];
const b64=(f,m)=>`data:${m};base64,${fs.readFileSync(f).toString('base64')}`;
const ph=Object.fromEntries(fs.readdirSync('photos').map(f=>[f.replace('.jpg',''),b64('photos/'+f,'image/jpeg')]));
const ORI={bre1:'52% 55%',orm3:'52% 58%',orv1:'50% 42%','sac-daim-gris-bleu':'50% 56%','sac-daim-chocolat':'50% 56%'};
const fonts=[['Bodoni','BodoniModa-normal-400'],['Inter','Inter-normal-400']].map(([n,f])=>`@font-face{font-family:${n};font-weight:400 800;src:url(${b64('../fonts/'+f+'.woff2','font/woff2')})}`).join('');
const html=v=>`<style>${fonts}*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;background:${v.bg};color:${v.ink}}
.s{position:absolute;inset:0;visibility:hidden}.t{position:absolute;left:70px;right:70px;top:170px;height:400px;display:flex;flex-direction:column;justify-content:center;gap:26px}
h1{font:400 128px/1.02 Bodoni;letter-spacing:-.02em;text-wrap:balance}.t p{font:600 42px/1.25 Inter}
.p{position:absolute;left:0;top:590px;width:1080px;height:1330px;overflow:hidden}.p img{width:100%;height:100%;object-fit:cover;display:block}
.o{position:absolute;left:70px;top:112px;font:400 38px/1 Bodoni;letter-spacing:.26em}
.b{position:absolute;left:70px;top:640px;font:700 40px/1 Inter;color:#fff;background:${v.ink};padding:24px 38px;border-radius:99px}</style><div id=c style="position:absolute;inset:0">
${v.s.map(([i,h,,k,p])=>`<div class=s><div class=t><h1>${h}</h1>${p?`<p>${p}</p>`:''}</div><div class=p><img style="transform-origin:${ORI[i]||'50% 55%'}" src="${ph[i]}"></div>${k==='fin'?'<div class=b>Lien en bio</div>':''}</div>`).join('')}</div><div class=o>ODELE</div>`;
(async()=>{const b=await chromium.launch();if(mode==='video')fs.mkdirSync('out',{recursive:true});
for(const v of V){const p=await b.newPage({viewport:{width:1080,height:1920}});await p.setContent(html(v));await p.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]));
const at=[];let a=0;for(const s of v.s){at.push(a);a+=s[2]}const L=a;
const over=await p.evaluate(()=>[...document.querySelectorAll('.t')].map(t=>t.scrollHeight>t.clientHeight||[...t.children].some(c=>c.scrollWidth>c.clientWidth)));console.log(v.f,L.toFixed(1)+'s','débordement:',over.some(Boolean));
const draw=t=>{let i=at.findLastIndex(z=>z<=t+1e-6);const u=t-at[i],d=v.s[i][2],z=v.s[i][3]==='zoom'?1.45:1,punch=t<.2?0:.05*Math.pow(1-Math.min(1,u/.22),3);return p.evaluate(([i,k])=>{document.querySelectorAll('.s').forEach((e,n)=>{e.style.visibility=n===i?'visible':'hidden';if(n===i)e.querySelector('img').style.transform=`scale(${k})`})},[i,z*(1+.05*u/d+punch)])};
fs.rmSync('frames',{recursive:true,force:true});fs.mkdirSync('frames');
if(mode==='planche'){for(const[i,z]of at.entries()){await draw(i?z+.4:0);await p.screenshot({path:`frames/${i}.png`})}
x('ffmpeg',['-y','-loglevel','error','-i','frames/%d.png','-vf','scale=270:-1,tile=6x1:padding=6:color=white','-frames:v','1',`planche-${v.f}.jpg`]);}
else{const n=Math.round(L*FPS);for(let f=0;f<n;f++){await draw(f/FPS);await p.screenshot({path:`frames/${String(f).padStart(4,'0')}.jpg`,type:'jpeg',quality:93})}
x('ffmpeg',['-y','-loglevel','error','-framerate','30','-i','frames/%04d.jpg','-i','son.m4a','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','medium','-c:a','aac','-b:a','160k','-af',`afade=t=out:st=${(L-.5).toFixed(2)}:d=0.5`,'-t',String(L.toFixed(3)),'-movflags','+faststart',`out/${v.f}.mp4`]);}
await p.close()}fs.rmSync('frames',{recursive:true,force:true});await b.close();
if(mode==='planche')x('bash',['-c','ffmpeg -y -loglevel error $(for f in planche-*.jpg;do echo -i $f;done) -filter_complex vstack=7 planche.jpg'])})()
