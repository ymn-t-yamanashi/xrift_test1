// 空のWebGL画面でブラウザーとOS由来のフレーム間隔を参考計測する。
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const profile = await mkdtemp(join(tmpdir(), 'xrift-empty-'))
let accept
const result = new Promise(resolve => accept = resolve)
const html = `<canvas width="1280" height="657"></canvas><script>
const gl=document.querySelector('canvas').getContext('webgl2');
const ext=gl && gl.getExtension('WEBGL_debug_renderer_info');
const renderer=ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
let last=0, start=0, samples=[];
function frame() {
 const now=performance.now();
 if (!start) start=now;
 if (last && now-start>2000) samples.push(now-last);
 last=now;
 if (gl) {gl.clearColor(0.1,0.2,0.1,1);gl.clear(gl.COLOR_BUFFER_BIT);}
 if (now-start<92000) requestAnimationFrame(frame);
 else {samples.sort((a,b)=>a-b); const n=samples.length;
 fetch('/report',{method:'POST',body:JSON.stringify({renderer,frames:n,fps:1000/(samples.reduce((a,b)=>a+b,0)/n),p99:samples[Math.ceil(n*.99)-1],max:samples[n-1],over:samples.filter(x=>x>1000/120).length})});}
}
requestAnimationFrame(frame);
</script>`
const server=createServer((req,res)=>{
 if(req.url==='/report'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{res.end('ok');accept(JSON.parse(body))})}
 else {res.setHeader('Content-Type','text/html');res.end(html)}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const browser=spawn(process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'),
 ['--headless','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-gpu','--disable-frame-rate-limit','--disable-gpu-vsync','--window-size=1280,800','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port],{stdio:'ignore'})
let timer
try {console.log(JSON.stringify(await Promise.race([result,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('timeout')),130000))])))}
finally {clearTimeout(timer);browser.kill('SIGTERM');server.close();await new Promise(r=>setTimeout(r,1000));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
