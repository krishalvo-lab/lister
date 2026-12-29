const { chromium, devices } = require('playwright');
const crypto=require('crypto');
const store={}; let putCount=0;
const sha=s=>crypto.createHash('sha1').update(s).digest('hex');
function seed(path,obj){const c=JSON.stringify(obj,null,2)+'\n';store[path]={content:c,sha:sha(c)};}
seed('lister/mat.json',{navn:'Fajitas',type:'handleliste',opprettet:'2026-11-03',avdelinger:['Frukt og grønt','Kjøtt og fisk','Annet'],
 punkter:[{id:'a1',tekst:'Paprika',mengde:'3 stk',avdeling:'Frukt og grønt',brukes_i:'Fajitas',merknad:'',butikk:'Rema',status:'Nei'},
          {id:'a2',tekst:'Kyllingfilet',mengde:'?',avdeling:'Kjøtt og fisk',brukes_i:'Fajitas',merknad:'Sjekk',butikk:'',status:'Usikker'}]});
async function handler(route){
  const req=route.request(); const u=new URL(req.url()); const m=req.method();
  const C={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,PUT,DELETE','access-control-expose-headers':'ETag'};
  if(m==='OPTIONS') return route.fulfill({status:204,headers:C});
  if(req.headers()['authorization']!=='Bearer good') return route.fulfill({status:401,headers:C,body:'{}'});
  if(u.pathname==='/repos/krishalvo-lab/lister-data') return route.fulfill({status:200,headers:{...C,'content-type':'application/json'},body:'{}'});
  let p=decodeURIComponent(u.pathname.replace('/repos/krishalvo-lab/lister-data/contents/',''));
  const H={...C,'content-type':'application/json'};
  if(m==='GET'){
    if(p==='lister'){const arr=Object.entries(store).map(([k,v])=>({type:'file',name:k.split('/')[1],path:k,sha:v.sha}));return route.fulfill({status:200,headers:H,body:JSON.stringify(arr)});}
    const f=store[p]; if(!f) return route.fulfill({status:404,headers:H,body:'{}'});
    return route.fulfill({status:200,headers:{...H,etag:'"'+f.sha+'"'},body:JSON.stringify({sha:f.sha,content:Buffer.from(f.content).toString('base64')})});
  }
  if(m==='PUT'){ const b=JSON.parse(req.postData()); const f=store[p];
    if(f && b.sha!==f.sha) return route.fulfill({status:409,headers:H,body:'{}'});
    if(!f && b.sha) return route.fulfill({status:409,headers:H,body:'{}'});
    const c=Buffer.from(b.content,'base64').toString('utf8'); store[p]={content:c,sha:sha(c+Math.random())}; putCount++; global.lastMsg=b.message;
    return route.fulfill({status:200,headers:H,body:JSON.stringify({content:{sha:store[p].sha}})});}
  if(m==='DELETE'){delete store[p];return route.fulfill({status:200,headers:H,body:'{}'});}
  route.fulfill({status:500});
}
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({...devices['iPhone 13']});
  await ctx.route('https://api.github.com/**',handler);
  await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,body:''}));
  const pg=await ctx.newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
  const ok=(c,m)=>{console.log((c?'OK  ':'FEIL ')+m); if(!c) process.exitCode=1;};
  await pg.goto('http://localhost:8765/');
  await pg.fill('#f-navn','Kristian'); await pg.fill('#f-token','good'); await pg.click('button[type=submit]');
  await pg.waitForSelector('.card'); await pg.click('.card'); await pg.waitForSelector('.item');
  ok(await pg.locator('.steg').count()===0,'ingen fremgangsmåte på liste uten trinn');
  await pg.click('[data-act=listmenu]'); await pg.click('[data-act=m-steg]');
  await pg.fill('#i-steg','1. Bland alt\nLa stå 5 min\n\nStek i 12 min');
  await pg.click('form[data-form=steg] button[type=submit]'); await pg.waitForTimeout(1500);
  let d=JSON.parse(store['lister/mat.json'].content);
  ok(d.instruksjoner.length===3 && d.instruksjoner[0].tekst==='Bland alt' && d.instruksjoner.every(t=>t.status==='Nei'&&/^[a-z0-9]{6}$/.test(t.id)),'3 trinn lagret, nummer fjernet, tom linje hoppet over');
  ok(d.punkter.length===2,'punkter urørt');
  const id0=d.instruksjoner[0].id;
  // handleliste: lukket som standard
  ok(await pg.locator('.steg-i').count()===0,'handleliste: fremgangsmåte lukket som standard');
  await pg.click('[data-act=stegvis]'); ok(await pg.locator('.steg-i').count()===3,'åpnes ved trykk');
  await pg.click('.steg-i:nth-child(2) button'); await pg.waitForTimeout(1500);
  d=JSON.parse(store['lister/mat.json'].content);
  ok(d.instruksjoner[1].status==='Ja' && d.instruksjoner[0].status==='Nei','trinn 2 avkrysset og lagret');
  // rediger: id og status beholdes for uendret tekst
  await pg.click('[data-act=listmenu]'); await pg.click('[data-act=m-steg]');
  await pg.fill('#i-steg','Bland alt\nLa stå 5 min\nRull boller\nStek i 12 min'); await pg.click('form[data-form=steg] button[type=submit]'); await pg.waitForTimeout(1500);
  d=JSON.parse(store['lister/mat.json'].content);
  ok(d.instruksjoner.length===4 && d.instruksjoner[0].id===id0 && d.instruksjoner[1].status==='Ja' && d.instruksjoner[2].status==='Nei','redigering beholder id og avkrysning');
  await pg.click('[data-act=stegreset]'); await pg.waitForTimeout(1500);
  d=JSON.parse(store['lister/mat.json'].content); ok(d.instruksjoner.every(t=>t.status==='Nei'),'nullstill trinn');
  await pg.screenshot({path:require('path').join(__dirname,'out-steg.png'),fullPage:true});
  // gruppering på «Brukes til»
  await pg.click('.chip:has-text("Brukes til")');
  ok((await pg.$$eval('.dept-h',e=>e.map(x=>x.firstChild.textContent))).join()==='Fajitas','gruppert etter brukes_i');
  ok(await pg.locator('.item .i-meta:has-text("Frukt og grønt")').count()===1,'avdeling vises som meta ved gruppering på bruk');
  await pg.click('.chip:has-text("Avdeling")');
  // kopi-deling tar med trinn
  await pg.click('[data-act=listmenu]');
  await pg.evaluate(()=>{ navigator.share=undefined; navigator.clipboard.writeText=async(t)=>{window.__copied=t;}; });
  await pg.click('[data-act=m-share]'); await pg.waitForTimeout(500);
  const url=await pg.evaluate(()=>window.__copied);
  const p2=await (await b.newContext({...devices['iPhone 13']})).newPage(); await p2.context().route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,body:''}));
  await p2.goto(url); await p2.waitForSelector('.item');
  ok(await p2.locator('.steg-h').count()===1,'mottaker av kopi ser fremgangsmåte');
  await p2.click('[data-act=stegvis]'); await p2.click('.steg-i:nth-child(1) button'); await p2.reload(); await p2.waitForSelector('.item');
  ok(await p2.locator('.steg-i.s-Ja').count()===1,'avkrysning lagres lokalt hos mottaker');
  ok(errs.length===0,'ingen JS-feil '+JSON.stringify(errs));
  await b.close();
})();
