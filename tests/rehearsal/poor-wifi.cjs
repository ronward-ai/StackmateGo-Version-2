// Players' phones on a venue network: the live connection strangled, and requests lost.
const X=require('./lib.cjs'),{seed}=require('./seed.cjs');
let fails=0;const ok=(c,m,x='')=>{if(!c)fails++;console.log((c?'  ok   ':'  FAIL ')+m,c?'':JSON.stringify(x).slice(0,400))};
(async()=>{const s=await seed();const b=await X.chromium.launch();const errs=[];const G='game_live';
 const p=(id,name,position)=>({id,name,isActive:!position,knockouts:0,rebuys:0,seated:false,...(position?{position}:{})});
 const save=players=>X.put('activeTournaments',G,{ownerId:s.uid,name:'Tonight',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),players,playerIds:players.map(x=>x.id),settings:{},blindLevels:[{small:25,big:50,duration:900}],levels:[{small:25,big:50,duration:900}],currentLevel:0,secondsLeft:900,isRunning:false,isPublished:true});
 await save([p('a','Amy'),p('b','Ben'),p('c','Cal')]);
 const txt=async q=>(await q.locator('body').innerText()).replace(/\n+/g,'|');
 const until=async(f,ms)=>{const t=Date.now();while(Date.now()-t<ms){if(await f())return true;await new Promise(r=>setTimeout(r,300))}return false};
 const phone=async(name,setup)=>{const q=await X.device(b,name,390,800,errs);await setup(q);return q};
 try{
  console.log('1. The live connection never gets through, ordinary requests do');
  const a=await phone('watching',q=>q.ctx.route(/127\.0\.0\.1:8181\/google/,r=>r.abort()));
  await a.goto('http://localhost:5077/tournament/'+G+'/participant-view');
  ok(await until(async()=>/Amy/.test(await txt(a)),9000),'the player sees the game',(await txt(a)).slice(0,300));
  await save([p('a','Amy'),p('b','Ben'),p('c','Cal'),p('d','Dee')]);
  ok(await until(async()=>/Dee/.test(await txt(a)),16000),'and it keeps up',(await txt(a)).slice(0,300));
  console.log('2. Nothing gets through for the first 12 seconds');
  let dead=true;const c=await phone('scanning',async q=>{await q.ctx.route(/127\.0\.0\.1:8181\/google/,r=>dead?r.abort():r.fallback());await q.ctx.route(/https:\/\/firestore\.googleapis/,r=>dead?r.abort():r.fallback())});
  await c.goto('http://localhost:5077/tournament/'+G+'/join');
  ok(await until(async()=>/Still trying/.test(await txt(c)),8000),'it says it is still trying',(await txt(c)).slice(0,200));
  await c.waitForTimeout(8000);dead=false;
  ok(await until(async()=>/Amy/.test(await txt(c)),14000),'then the names appear by themselves',(await txt(c)).slice(0,300));
  await c.getByText('Amy',{exact:true}).first().click();
  ok(await until(async()=>!!(await X.get('activeTournaments',G)).claims?.a,20000),'and check-in works',(await X.get('activeTournaments',G)).claims);
  console.log('3. A game that is not there');
  const d=await phone('lost',async()=>{});await d.goto('http://localhost:5077/tournament/nope/join');
  ok(await until(async()=>/not found/i.test(await txt(d)),8000),'says so');
  console.log('4. The connection check');
  const e=await phone('check',q=>q.ctx.route(/securetoken/,r=>r.abort()));await e.ctx.route(/https:\/\/identitytoolkit|https:\/\/firestore\.googleapis\.com\/\?/,r=>r.fulfill({status:404,body:''}));
  await e.goto('http://localhost:5077/check.html');await until(async()=>/Trouble|All good|slowly/.test(await e.locator('#say').innerText()),20000);
  ok(/Trouble reaching: Staying signed in\./.test(await e.locator('#say').innerText()),'names what is blocked',await e.locator('#out').inputValue());
  await e.screenshot({path:require('os').tmpdir()+'/check.png'});
 }catch(e){fails++;console.log('CRASH',e.stack.slice(0,900))}
 console.log('\nFAILS',fails,'\nCONSOLE',[...new Set(errs)].slice(0,8));await b.close();process.exit(0)})();
