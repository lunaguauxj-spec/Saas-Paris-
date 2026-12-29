// node mondes.cjs planche | video
const {chromium}=require('playwright'),fs=require('fs'),{execFileSync:x}=require('child_process');process.chdir(__dirname);
const b64=(f,m)=>`data:${m};base64,${fs.readFileSync(f).toString('base64')}`,L=12.6,FPS=30,out='../out/9-un-sac-huit-styles.mp4';
const F=(n,f,s)=>`@font-face{font-family:${n};${s}src:url(${b64('../../fonts/'+f,'font/woff2')})}`;
const html=`<style>${F('Bodoni','BodoniModa-normal-400.woff2','')}${F('BodoniI','BodoniModa-italic-400.woff2','font-style:italic;')}${F('Inter','Inter-normal-400.woff2','font-weight:400 800;')}</style><canvas id=c width=1080 height=1920></canvas>`;
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}),mk=async()=>{const p=await b.newPage();p.on('pageerror',e=>console.log('ERR',e.message));await p.setContent(html);for(const f of['three.min.js','scene.js','sacs.js'])await p.addScriptTag({path:f});await p.evaluate(s=>prepare(s),b64('../marque/img/croco-rouge.png','image/png'));return p};
const im=async(p,t,f)=>fs.writeFileSync(f,Buffer.from((await p.evaluate(t=>{const c=document.getElementById('c'),g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);dessine(g,t);return c.toDataURL('image/jpeg',.94)},t)).split(',')[1],'base64'));
fs.rmSync('frames',{recursive:true,force:true});fs.mkdirSync('frames');fs.mkdirSync('../out',{recursive:true});
if(process.argv[2]=='planche'){const p=await mk(),T=[0,.3,...[0,1,2,3,4,5,6,7].map(m=>1.27+m*1.025+.6),2.36,9.9,11.5,12.5];for(const[i,t]of T.entries())await im(p,t,`frames/${i}.jpg`);x('ffmpeg',['-y','-loglevel','error','-i','frames/%d.jpg','-vf','scale=270:-1,tile=7x2:padding=6:color=white','-frames:v','1','planche.png'])}
else{const n=Math.floor(L*FPS),w=4;await Promise.all([...Array(w).keys()].map(async k=>{const p=await mk();for(let f=k;f<n;f+=w)await im(p,f/FPS,`frames/${String(f).padStart(4,'0')}.jpg`)}));
x('ffmpeg',['-y','-loglevel','error','-framerate','30','-i','frames/%04d.jpg','-i','../son.m4a','-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-preset','medium','-maxrate','16M','-bufsize','24M','-c:a','aac','-b:a','160k','-af','afade=t=out:st=12.1:d=0.5','-t',(n/FPS).toFixed(3),'-movflags','+faststart',out])}
fs.rmSync('frames',{recursive:true,force:true});await b.close()})()
