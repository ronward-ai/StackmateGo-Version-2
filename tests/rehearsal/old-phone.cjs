// 23 December: a phone still holding a game from months ago, on a slow connection.
// Next Game brought the old game back, and its players were filed in this season.
const X=require('./lib.cjs'),{seed}=require('./seed.cjs');const O=require('os').tmpdir()+'/';
let fails=0;const ok=(c,m,x='')=>{if(!c)fails++;console.log((c?'  ok   ':'  FAIL ')+m,c?'':JSON.stringify(x).slice(0,500))};
(async()=>{const s=await seed();const b=await X.chromium.launch();const errs=[];
 const OLD='game_1779000000000_oldone',then='2026-05-17T08:00:00.000Z';
 const out=(id,name,position)=>({id,name,isActive:false,position,knockouts:0,rebuys:0,seated:false,prizeMoney:0});
 const players=[out('x1','Xav',4),out('x2','Yan',3),out('x3','Zed',2),{id:'x4','name':'Wes',isActive:true,knockouts:3,rebuys:0,seated:false}];
 await X.put('activeTournaments',OLD,{ownerId:s.uid,name:'Old night',createdAt:then,updatedAt:then,players,playerIds:['x1','x2','x3','x4'],settings:{isSeasonTournament:true},isSeasonTournament:true,isPublished:false,currentLevel:0,secondsLeft:900,isRunning:false});
 const old=async()=>(await X.list('tournamentResults')).filter(r=>r.tournamentId===OLD);
 const arrive=async(name,delay)=>{const p=await X.device(b,name,390,800,errs);await X.signIn(p,'td@example.com','secret123');
  await p.evaluate(([uid,OLD,players,then])=>{localStorage.removeItem('activeDirectorTournamentId');localStorage.setItem('tournamentLocalGameId::'+uid,OLD);
   localStorage.setItem('tournamentLocalProgress::'+uid,JSON.stringify({localGameId:OLD,players,currentLevel:0,secondsLeft:900,isRunning:false,updatedAt:then}));
   localStorage.setItem('tournamentSettings::'+uid,JSON.stringify({isSeasonTournament:true}));},[s.uid,OLD,players,then]);
  if(delay)await p.ctx.route(/https:\/\/firestore\.googleapis\.com/,async r=>{await new Promise(f=>setTimeout(f,delay));await r.fallback()});
  await p.goto('http://localhost:5077/?home=1');return p;};
 const txt=async p=>(await p.locator('body').innerText()).replace(/\n+/g,'|');
 try{
  console.log('1. The phone opens, on a slow connection');
  const p=await arrive('phone',6000);await p.getByRole('button',{name:/Next Game/}).waitFor({timeout:15000});await p.waitForTimeout(1500);
  ok(!/Zed/.test(await txt(p)),'a game from May is not on screen');
  console.log('2. Next Game, straight away');
  await p.getByRole('button',{name:/Next Game/}).click();await p.getByRole('button',{name:/Start (Game|Next)/}).first().click();await p.waitForTimeout(12000);
  await p.screenshot({path:O+'old-phone.png'});
  ok(!/Zed/.test(await txt(p)),'the new game stays empty',await p.url());
  ok((await old()).length===0,'nothing from the old game is filed in the league',(await old()).map(r=>[r.seasonId,r.position]));
  for(const n of ['Amy','Ben','Cal']){await p.fill('input[placeholder="Enter player name..."]',n);await p.keyboard.press('Enter');}
  await p.waitForTimeout(14000);
  const g=(await X.list('activeTournaments')).filter(x=>x.id!==OLD);ok(g.length===1&&g[0].players?.length===3,'tonight is saved as its own game',g.map(x=>x.players?.length));
  await p.ctx.close();
  console.log('3. Another phone opens the old game itself');
  const q=await arrive('phone2',0);await q.goto('http://localhost:5077/tournament/'+OLD+'/director');await q.waitForTimeout(9000);
  ok(/Zed/.test(await txt(q)),'it opens');
  ok((await old()).length===0,'and still files nothing',(await old()).map(r=>[r.seasonId,r.position]));
  const names=(await X.list('leaguePlayers')).length;ok(names===14,'no new league players',names);
  await q.ctx.close();
  console.log('4. A stray game already in the season is taken out');
  const at=new Date('2026-12-23T20:00:00Z'),S='stray';
  await X.put('activeTournaments',S,{ownerId:s.uid,name:'Stray',createdAt:'2026-12-22T08:00:00.000Z',updatedAt:then,players:players.map(x=>x.id==='x2'?{...x,name:'Amy'}:x),settings:{isSeasonTournament:true,leagueId:'leagueA',seasonId:'seasonOD'},isSeasonTournament:true,currentLevel:0,secondsLeft:900,isRunning:false});
  await X.put('leaguePlayers','lpX',{name:'Xav',leagueId:'leagueA',totalPoints:0});
  const row=(lp,pos)=>({leagueId:'leagueA',leaguePlayerId:lp,seasonId:'seasonOD',tournamentId:S,position:pos,totalPlayers:4,points:77,knockouts:0,prizeMoney:0,buyIn:10,createdAt:at,tournamentDate:at});
  await X.put('tournamentResults','stray_x',row('lpX',4));await X.put('tournamentResults','stray_a',row('lp0',3));
  const before=(await X.list('tournamentResults')).filter(r=>r.tournamentId!==S);
  const l=await X.device(b,'laptop',1280,900,errs);await X.signIn(l,'td@example.com','secret123');await l.goto('http://localhost:5077/?home=1');await l.waitForTimeout(2500);
  const lg=l.getByRole('button',{name:/^League$/}).first();if(await lg.isEnabled())await lg.click();await l.waitForTimeout(2500);
  ok(/Xav/.test(await txt(l)),'the stranger is in the table first');
  await l.getByRole('tab',{name:'Players'}).click();await l.getByRole('button',{name:/^Game 12/}).click();await l.getByText('Remove from this season').click();await l.screenshot({path:O+'remove.png'});
  const list=await l.getByTestId('results-to-remove').innerText();ok(/Xav/.test(list)&&/Amy/.test(list),'it lists both results',list);
  await l.getByRole('button',{name:'Remove game 12'}).click();await l.waitForTimeout(3000);
  const after=await X.list('tournamentResults');ok(after.every(r=>r.tournamentId!==S),'both are gone');
  ok(after.length===before.length&&before.every(r=>after.some(x=>x.id===r.id&&x.updateTime===r.updateTime)),'every other result untouched',[before.length,after.length]);
  ok(!/Xav/.test(await txt(l)),'the stranger is out of the table');
  await l.goto('http://localhost:5077/tournament/'+S+'/director');await l.waitForTimeout(9000);
  const back=(await X.list('tournamentResults')).filter(r=>r.tournamentId===S).map(r=>[r.id,r.seasonId,r.position]);
  ok(/Zed/.test(await txt(l)),'it can still be opened',[l.url(),(await txt(l)).slice(0,400)]);
  ok(back.length===0,'and that does not put it back',[back,(await X.get('seasons','seasonOD')).excludedGames]);
 }catch(e){fails++;console.log('CRASH',e.stack.slice(0,1500))}
 console.log('\nFAILS',fails,'\nCONSOLE',[...new Set(errs)].slice(0,8));await b.close();process.exit(0)})();
