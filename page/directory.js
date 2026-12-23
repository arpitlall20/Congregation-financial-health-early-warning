// The Directory: the real congregation list, kept in the database behind server.py.
{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const TABS={open:['Open',c=>!c.removed_at&&c.status==='open'],closed:['Closed',c=>!c.removed_at&&c.status==='closed'],check:['Needs checking',c=>!c.removed_at&&c.check_note],removed:['Removed',c=>c.removed_at]};
const INPUTS=['name','presbytery_id','status','street','suburb','state','postcode','postal_street','postal_suburb','postal_state','postal_postcode','phone','email','check_note'];
let data=null,tab='open',editing=null,removing=null,sameName=false;
const squash=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const day=t=>new Date(t).toLocaleDateString('en-AU',{day:'numeric',month:'long',year:'numeric'});
const place=c=>[c.suburb||c.postal_suburb,c.state||c.postal_state].filter(Boolean).join(', ');
const say=t=>$('d-said').textContent=t;

async function send(path,body){
 let r;try{r=await fetch('/api/congregations'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
 catch{throw Object.assign(new Error('The database did not answer, so nothing was saved. Check that server.py is still running.'),{code:'offline'})}
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error||'That did not work, so nothing was saved.'),{code:j.code});return j}

async function load(){
 try{const r=await fetch('/api/directory');if(!r.ok||!(r.headers.get('content-type')||'').includes('json'))throw 0;data=await r.json()}catch{data=null}
 $('d-off').hidden=!!data;$('d-on').hidden=!data;
 $('src-dir').textContent=BRAND.notice+(data?' These are the congregations in your database, not the made-up ones in the Register.':'');
 if(!data)return;
 const was=$('d-pres').value;
 $('d-pres').innerHTML='<option value="">All presbyteries</option>'+data.presbyteries.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');$('d-pres').value=was;
 $('f-presbytery_id').innerHTML='<option value="">Choose one</option>'+data.presbyteries.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
 draw()}

function draw(){
 const pres=+$('d-pres').value,q=squash($('d-q').value),inPres=data.congregations.filter(c=>!pres||c.presbytery_id===pres);
 $('d-tabs').innerHTML=Object.entries(TABS).map(([k,[t,f]])=>`<button data-tab="${k}" aria-pressed="${tab===k}">${t} ${inPres.filter(f).length}</button>`).join('');
 const rows=inPres.filter(TABS[tab][1]).filter(c=>[c.name,c.suburb,c.postal_suburb,c.postcode,c.email].some(v=>v.toLowerCase().includes(q))),gone=tab==='removed';
 $('d-table').tHead.innerHTML='<tr>'+['Congregation','Presbytery','Place',...(gone?['Removed','Reason']:['Phone','Email','Returns']),''].map(h=>`<th scope="col" class="t"${h?'':' aria-label="Actions"'}>${h}</th>`).join('')+'</tr>';
 $('d-table').tBodies[0].innerHTML=rows.map(c=>{const y=window.returnYears(c.name);return `<tr data-id="${c.id}"><td class="name">${gone?esc(c.name):`<button data-do="edit">${esc(c.name)}</button>`}${c.check_note&&!gone?`<p class="small">${esc(c.check_note)}</p>`:''}</td><td class="t">${esc(c.presbytery)}</td><td class="t">${esc(place(c))||'–'}</td>`+
  (gone?`<td class="t">${day(c.removed_at)}</td><td class="t wraps">${esc(c.removed_reason)||'–'}</td><td><button data-do="restore">Restore</button></td>`
  :`<td class="t">${esc(c.phone)||'–'}</td><td class="t wraps">${esc(c.email).replace(/,\s*/g,'<br>')||'–'}</td><td class="t">${y.length?(y.length>1?`${y[0]} to ${y.at(-1)}`:y[0]):'None yet'}</td><td><button data-do="remove" aria-label="Remove ${esc(c.name)}">Remove</button></td>`)+'</tr>'}).join('')||`<tr><td class="t" colspan="7">${data.congregations.length?'No congregations match.':'The database is empty. Add a congregation, or import a list as the README describes.'}</td></tr>`}

function form(c){
 editing=c;sameName=false;$('d-form-title').textContent=c?c.name:'Add a congregation';$('d-form-msg').textContent='';$('d-save').textContent=c?'Save changes':'Add congregation';
 const v=c||{status:'open',state:'QLD',postal_state:'QLD',presbytery_id:$('d-pres').value};
 for(const k of INPUTS)$('f-'+k).value=v[k]??'';$('d-form').showModal();$('f-name').focus()}

// Removing asks twice: first what will happen, then the name typed in full.
function askRemove(c){removing=c;$('d-rm-name').textContent=c.name;$('d-rm-where').textContent=[c.presbytery+' presbytery',place(c)].filter(Boolean).join(', ');$('d-rm-why').value='';$('d-remove1').showModal();$('d-rm-cancel').focus()}
function askAgain(){$('d-remove1').close();$('d-rm2-name').textContent=removing.name;$('d-rm-typed').value='';$('d-rm-msg').textContent='';$('d-rm-go').disabled=true;$('d-remove2').showModal();$('d-rm-typed').focus()}

$('d-tabs').onclick=e=>{const b=e.target.closest('button');if(b){tab=b.dataset.tab;draw()}};
$('d-q').oninput=draw;$('d-pres').onchange=draw;$('d-add').onclick=()=>form(null);
$('d-table').onclick=async e=>{const b=e.target.closest('[data-do]');if(!b)return;const c=data.congregations.find(x=>x.id===+b.closest('tr').dataset.id);
 if(b.dataset.do==='edit')form(c);if(b.dataset.do==='remove')askRemove(c);
 if(b.dataset.do==='restore'){try{await send(`/${c.id}/restore`,{});await load();say(`${c.name} is back on the list.`)}catch(x){say(x.message)}}};
document.querySelectorAll('dialog [data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('f-name').oninput=$('f-presbytery_id').onchange=()=>{if(sameName){sameName=false;$('d-form-msg').textContent='';$('d-save').textContent=editing?'Save changes':'Add congregation'}};
$('d-form').querySelector('form').onsubmit=async e=>{e.preventDefault();$('d-save').disabled=true;
 const body=Object.fromEntries(INPUTS.map(k=>[k,$('f-'+k).value]));if(sameName)body.allow_same_name=true;
 try{await send(editing?`/${editing.id}/update`:'',body);$('d-form').close();if(!editing)tab=body.status;await load();say(editing?`Saved ${body.name.trim()}.`:`Added ${body.name.trim()}.`)}
 catch(x){sameName=x.code==='same_name';$('d-form-msg').textContent=x.message;if(sameName)$('d-save').textContent='Save it anyway'}
 finally{$('d-save').disabled=false}};
$('d-rm-next').onclick=askAgain;
$('d-rm-typed').oninput=()=>$('d-rm-go').disabled=squash($('d-rm-typed').value)!==squash(removing.name);
$('d-remove2').querySelector('form').onsubmit=async e=>{e.preventDefault();if($('d-rm-go').disabled)return;$('d-rm-go').disabled=true;
 try{await send(`/${removing.id}/remove`,{confirm_name:$('d-rm-typed').value,reason:$('d-rm-why').value});$('d-remove2').close();await load();say(`Removed ${removing.name}. You can restore it from the Removed list.`)}
 catch(x){$('d-rm-msg').textContent=x.message;$('d-rm-go').disabled=false}};
const shown=()=>{const on=location.hash==='#directory';$('src-dir').hidden=!on;$('src').hidden=on;if(on){say('');load()}};
addEventListener('hashchange',shown);shown();
}
