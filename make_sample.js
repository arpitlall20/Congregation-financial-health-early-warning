// Writes the synthetic returns. Every congregation is invented.
const fs=require('fs'),E=require('./page/engine.js');
let s=20261;const rnd=()=>(s=(s*16807)%2147483647)/2147483647, jit=p=>1+(rnd()*2-1)*p;
const Y=[2019,2020,2021,2022,2023,2024,2025,2026];
// name, offerings, growth, givers, giver growth, property income, grants, ministry, property, other, months of reserves in 2026, changes by year
const C=[
['Fernmere',118,.032,84,.005,22,0,88,24,25,13],
['Kettle Bay',96,-0.085,71,-0.11,14,0,82,22,17,5.4,{from:2021}],
['Old Quarry Road',74,-0.045,52,-0.05,30,0,70,19,14,7,{one_off_income:{2024:18,2026:42},from:2022}],
['Lanternhill',152,.03,103,.01,35,0,104,38,38,16],
['Saltmarsh and District',42,-0.09,33,-0.12,8,18,58,16,7,2.4,{from:2021}],
['Tarrow Creek',88,.028,60,0,16,0,76,17,15,12],
['Bellwether Street',69,-.01,48,-.02,96,0,92,38,30,9],
['Pinder Flats',55,.03,41,.01,9,0,42,12,9,14],
['Upper Merrin',61,-0.03,44,-0.04,12,0,64,14,8,13,{ministry_costs:{2026:21},from:2022}],
['St Aldhelm, Corran',134,.027,90,.004,41,0,98,52,30,11,{property_costs:{2025:168}}],
['Thistledown',80,-0.075,57,-0.08,20,0,71,20,12,6.5,{from:2022}],
['Harrow Lane',49,.035,37,.02,6,34,62,13,12,8],
['Gullwing Point',102,.03,73,.008,28,0,86,25,18,10],
['Bracken Vale',37,-0.03,27,-0.05,11,0,16,24,8,8,{from:2021}],
['Millrace',91,.031,66,.012,19,0,78,17,14,12],
['Dunmore Ridge',58,-0.12,46,-0.15,15,0,56,17,9,3.1,{from:2022}],
['Copperfield North',110,.029,79,.006,24,0,90,24,18,11],
['Wrenfield',66,.018,47,-.01,18,0,60,16,9,10,{days_late:{2025:41,2026:97}}],
['Ashgrove Hollow',73,.03,51,.01,12,0,62,15,8,13],
['The Causeway',45,.06,30,.07,5,40,58,14,15,8],
['Larkspur Junction',84,-0.03,58,-0.03,31,0,78,24,11,8.5,{from:2023}],
['Nettlebrook',52,.025,38,0,14,0,46,13,7,14,{skip:[2023]}],
['Rookwood Terrace',63,-0.05,45,-0.06,10,0,60,15,8,6.8,{skip:[2026],from:2022}],
['Fairlight East (new)',40,.08,28,.1,0,55,68,8,12,5.5,{start:2025}],
];
const out=[E.FIELDS.join(',')];
for(const [n,of,g,gv,gg,pi,gr,mi,pr,ot,months,ev={}] of C){
 const up=i=>1.03**i,k=(f,y,v)=>ev[f]?.[y]!=null?ev[f][y]*1000:Math.round(v*100)*10;
 const from=ev.from??2019,path=(v,early,late,i)=>v*(1+early)**Math.min(i,from-2019)*(1+late)**Math.max(0,i-(from-2019));
 const years=ev.start?Y.filter(y=>y>=ev.start):Y;
 const base=years.map(y=>{const i=y-2019;return{congregation:n,year:y,offerings:k('offerings',y,path(of,.028,g,i)*jit(.02)),property_income:k('property_income',y,pi*up(i)*jit(.03)),grants:k('grants',y,gr*1.02**i),
  other_income:0,one_off_income:k('one_off_income',y,0),ministry_costs:k('ministry_costs',y,mi*up(i)*jit(.015)),property_costs:k('property_costs',y,pr*up(i)*jit(.05)),other_costs:k('other_costs',y,ot*up(i)*jit(.05)),
  available_reserves:0,restricted_funds:Math.round(of*.15)*1000,regular_givers:Math.round(path(gv,0,gg,i)*jit(.015)),days_late:ev.days_late?.[y]??Math.floor(rnd()*22)}});
 // Reserves follow from the accounts: last year's balance, 3% interest, income in, spending out.
 // The opening balance is solved so that the final one covers the chosen number of months.
 const run=c=>{let low=1e12;for(const r of base){r.other_income=Math.max(0,Math.round(c*.003)*10);c+=E.regular(r)+r.one_off_income-E.spending(r);r.available_reserves=Math.round(c);low=Math.min(low,c)}return low};
 const want=E.spending(base.at(-1))/12*months;let a=-2e6,b=2e6;for(let i=0;i<60;i++){const m=(a+b)/2;run(m);base.at(-1).available_reserves<want?a=m:b=m}
 const lowest=run(b);if(lowest<0||b<0)console.log('CHECK',n,'opening',Math.round(b),'lowest',Math.round(lowest));
 for(const r of base)if(!ev.skip?.includes(r.year))out.push(E.FIELDS.map(f=>/[",]/.test(r[f])?`"${r[f]}"`:r[f]).join(','));}
fs.writeFileSync('page/sample-returns.csv',out.join('\n')+'\n');
const p=E.parseCSV(out.join('\n'));console.log(p.errors,p.rows.length);
for(const a of E.assessAll(p.rows))console.log(a.level.padEnd(6),a.points,a.name.padEnd(24),(a.cover||0).toFixed(1),'was',(E.cover(a.rows[0])||0).toFixed(0),(a.runway||0).toFixed(1),a.signs.map(s=>s.id+s.sev).join(' '),'|',a.history.map(h=>({soon:'S',watch:'w',none:'.',short:'x'})[h.level]||'-').join(''));
