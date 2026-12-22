const {put,wipe,signUp}=require('./lib.cjs');
exports.names=['Amy','Ben','Cal','Dan','Eve','Fay','Gus','Hal','Ivy','Jon','Kim','Lee','Mia','Ned'];
// Scoring nobody would get by default: 77 x (field - place + 1)
exports.seed=async()=>{await wipe();const uid=await signUp('td@example.com','secret123');const L='leagueA',S='seasonOD';
 await put('leagues',L,{name:'Rehearsal League',ownerId:uid,activeSeasonId:S,createdAt:new Date('2026-09-20')});
 await put('leagues','leagueB',{name:'Other League',ownerId:uid,activeSeasonId:'seasonB',createdAt:new Date('2026-09-21')});
 await put('seasons',S,{name:'Autumn 2026',leagueId:L,startDate:'2026-10-01T00:00:00.000Z',endDate:'2026-12-31T00:00:00.000Z',numberOfGames:13,status:'active'});
 await put('seasons','seasonB',{name:'B season',leagueId:'leagueB',startDate:'2026-10-01T00:00:00.000Z',endDate:'2026-12-31T00:00:00.000Z',numberOfGames:5,status:'active'});
 const ps=[];exports.names.forEach((n,i)=>ps.push(put('leaguePlayers','lp'+i,{name:n,leagueId:L,totalPoints:0})));
 for(let g=1;g<=11;g++)exports.names.forEach((n,i)=>{const pos=((i+g)%14)+1;const at=new Date(Date.UTC(2026,9,7+7*(g-1),21,pos));ps.push(put('tournamentResults',`g${g}_${i}`,{leagueId:L,leaguePlayerId:'lp'+i,seasonId:S,tournamentId:'old'+g,position:pos,totalPlayers:14,points:77*(15-pos),knockouts:1,prizeMoney:pos===1?84:0,buyIn:10,rebuys:0,reEntries:0,addons:0,bountyWinnings:0,rebuyAmount:10,addonAmount:0,tournamentDate:at,createdAt:at}))});
 await Promise.all(ps);return{uid,L,S};};
