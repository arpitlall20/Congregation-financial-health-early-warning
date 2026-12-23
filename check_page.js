const {chromium}=require(require('child_process').execSync('npm root -g').toString().trim()+'/playwright');const http=require('http'),fs=require('fs');
http.createServer((q,r)=>{const f='page'+(q.url==='/'?'/index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',f.endsWith('html')?'text/html':f.endsWith('js')?'text/javascript':'text/csv');r.end(fs.readFileSync(f))}).listen(8123,async()=>{
const b=await chromium.launch();for(const [n,w,th] of [['w',1280,'light'],['m',390,'light'],['d',720,'dark']]){const p=await b.newPage({viewport:{width:w,height:900}});p.on('pageerror',e=>console.log('ERR',e.stack.slice(0,600)));p.on('console',m=>m.type()==='error'&&console.log(n,m.text()));
await p.addInitScript(t=>document.addEventListener('DOMContentLoaded',()=>document.documentElement.dataset.theme=t),th);await p.goto('http://localhost:8123/');await p.waitForSelector('#c1 svg');
console.log(n,'overflow',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),await p.textContent('#kn'));
if(n==='w'){await p.click('[data-name="Old Quarry Road"]');await p.locator('#c1').scrollIntoViewIfNeeded();await p.hover('#c1');console.log(await p.innerText('#c1 .tip'));
await p.selectOption('#act','Make contact');await p.reload();await p.waitForSelector('#c1 svg');await p.click('[data-name="Old Quarry Road"]');console.log('kept:',await p.inputValue('#act'))}
await p.screenshot({path:n+'.png',fullPage:true});
if(n==='w'){await p.fill('#r-cover-0','20');console.log('after change',await p.textContent('#kn'),await p.textContent('#tabs'));await p.click('#reset');
const h=require('./page/engine.js').FIELDS.join(',');await p.fill('#csv',h+'\n<img src=x onerror=alert(1)>,2026,1000,0,0,0,0,1,1,1,5,,,');await p.click('#load');console.log(await p.textContent('#msg'),'|',await p.textContent('#detail h2'));
await p.fill('#csv',h+'\nX,20,a,0,0,0,0,1,1,1,5,,,');await p.click('#load');console.log(await p.textContent('#msg'));await p.click('#sample');console.log(await p.textContent('#kn'))}}
await b.close();process.exit()});
