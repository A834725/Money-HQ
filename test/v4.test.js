import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, net, monthly, today, shiftDay, editTransaction, split, spendingPlan, availableForGoal, reserved,
  suggestion, sum, eventTotals } from '../js/finance.js';
import { initial, open, validate, PRE_V4, VERSION } from '../js/storage.js';
import { goalSchedule, goalFunds, payHistory, recordBill, recordPay, paydayPreview, reviewData, fuelPattern } from '../js/cycle.js';
import { recapData, scenario, planScore } from '../js/insights.js';
import { protectBackup, readProtected, isProtected } from '../js/backup.js';
import { calendarEvents } from '../js/reports.js';
import { applyChecks, findChecks } from '../js/checks.js';

const date = today();
const day = n => shiftDay(date,n);
const goal = () => ({ id:'trip', name:'Trip', icon:'plane', priority:1, account:'vault', kind:'standard',
  deadline:day(70), target:30000, contributions:[] });
const tx = (id,amount,extra = {}) => ({id,amount,account:'revolut',date,note:'',type:'expense',category:'Travel',...extra});
const wage = (id, day, value = 20000, allocation = initial().allocation) =>
  ({id,date:day,type:'pay',note:'',amount:value,parts:split(value,allocation)});
const bill = () => ({id:'rent',name:'Rent',amount:9000,frequency:'monthly',due:date,paid:[]});
function disk(raw) {
  const values = new Map([[KEY,raw]]);
  return {getItem:k=>values.get(k) ?? null, setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
function tripPlan() {
  const s = initial();
  s.goals.push(goal());
  recordPay(s,wage('p',day(-7)),{goalId:'trip',amount:3600});
  return s;
}

test('V3 upgrade preserves the exact original, including preferences, extras and reservations',()=>{
  const v3 = initial();
  delete v3.events;
  v3.version = 5;
  v3.balances.boi = 12345;
  v3.preferences = { nextPay:day(4),buffer:100,hidden:['month'] };
  v3.extras.push({id:'bank-test',name:'Example',kind:'bank'});
  v3.balances['bank-test'] = 999;
  v3.goals.push(goal());
  v3.transactions = [tx('a',1000,{type:'income',source:'gift',fuel:700})];
  const raw = JSON.stringify(v3,null,2);
  const local = disk(raw);
  const store = open(local);
  assert.equal(store.error,undefined);
  assert.equal(store.state.version,VERSION);
  assert.equal(store.preV4(),raw);
  assert.deepEqual(store.state.preferences,v3.preferences);
  assert.deepEqual(store.state.goals,v3.goals);
  assert.deepEqual(store.state.balances,v3.balances);
  assert.equal(store.state.transactions[0].fuel,700);
  assert.deepEqual(store.state.events,[]);
  assert.equal(open(local).preV4(),raw);
  store.erase();
  assert.equal(local.getItem(PRE_V4),null);
  const full = disk(raw);
  const locked = open({...full,setItem:(k,v)=>{ if(k===PRE_V4) throw Error('Storage full'); full.setItem(k,v); }});
  assert.match(locked.error,/Storage full/);
  assert.equal(full.getItem(KEY),raw);
});

test('pay history groups dates, ignores one-offs and never forecasts an overdue cheque as income',()=>{
  const s=initial();
  assert.equal(payHistory(s).estimate,null);
  for (const t of [wage('a',day(-20),4000),wage('b',day(-20),1300),wage('c',day(-13),12000),
    wage('d',day(-6),40000),tx('gift',90000,{type:'income',source:'gift'})]) editTransaction(s,t);
  assert.deepEqual(payHistory(s),{count:3,interval:7,last:day(-6),typical:12000,estimate:day(1)});
  assert.equal(payHistory(s,day(3)).estimate,null);
  const schedule = goalSchedule(s,goal());
  assert.equal(schedule.count,10);
  assert.equal(schedule.each,3000);
  assert.equal(schedule.projected,24000);
  assert.equal(goalSchedule(s,goal(),date,true).count,11);
  assert.equal(s.preferences.nextPay,null);
});

test('payday preview does not post money, recording reserves inside the same split, undoing the pay releases it',()=>{
  const s=initial();
  s.goals=[goal()];
  const forecast = paydayPreview(s,20000,s.allocation,day(5));
  assert.equal(forecast.plan.free,6000);
  assert.equal(net(s.balances),0);
  assert.throws(()=>recordPay(s,wage('p',date),{goalId:'trip',amount:4001}),/within/);
  recordPay(s,wage('p',date),{goalId:'trip',amount:3000,nextPay:day(5)});
  assert.equal(s.preferences.nextPay,day(5));
  assert.equal(net(s.balances),20000);
  assert.equal(availableForGoal(s,'vault'),1000);
  assert.equal(validate(s).goals[0].contributions[0].payId,'p');
  editTransaction(s,wage('p',day(-1)));
  assert.equal(s.goals[0].contributions[0].date,day(-1));
  editTransaction(s,wage('p',day(-1),10000));
  assert.throws(()=>validate(s),/linked goal/);
  editTransaction(s,null,'p');
  assert.equal(s.goals[0].contributions.length,0);
  assert.equal(net(s.balances),0);
});

test('goal purchases reduce the held amount once, preserve progress, and cannot predate or exceed funds',()=>{
  const s=tripPlan();
  const t=tx('flight',2000,{goalId:'trip',account:'vault'});
  editTransaction(s,t);
  assert.equal(availableForGoal(s,'vault'),400);
  assert.equal(reserved(s,'vault',day(-1)),3600);
  const funds=goalFunds(validate(s),s.goals[0]);
  assert.equal(funds.saved,3600);
  assert.equal(funds.spent,2000);
  assert.equal(funds.held,1600);
  assert.equal(net(s.balances),18000);
  for (const changes of [{amount:3601},{date:day(-8)},{account:'boi'},{category:'Fuel'}]) {
    const copy=structuredClone(s);
    editTransaction(copy,{...t,...changes});
    assert.throws(()=>validate(copy));
  }
  const removed=structuredClone(s);
  editTransaction(removed,null,'p');
  assert.throws(()=>validate(removed),/reserved/);
  editTransaction(s,null,t.id);
  assert.equal(reserved(s,'vault'),3600);
  assert.equal(net(s.balances),20000);
});

test('bill expense and paid flag are paired through editing, deleting and duplicate attempts',()=>{
  const s=initial();
  s.recurring=[bill()];
  recordBill(s,'rent',date,tx('expense',9000));
  assert.equal(spendingPlan(s).due,0);
  assert.equal(validate(s).transactions[0].billDue,date);
  assert.throws(()=>recordBill(s,'rent',date,tx('e',9000)),/already/);
  editTransaction(s,tx('expense',8500));
  assert.equal(validate(s).transactions[0].billId,'rent');
  assert.equal(net(s.balances),-8500);
  const forged=structuredClone(s);
  forged.transactions.push({...forged.transactions[0],id:'another'});
  assert.throws(()=>validate(forged),/duplicated/);
  editTransaction(s,null,'expense');
  assert.equal(spendingPlan(s).due,9000);
  assert.equal(net(s.balances),0);
});

test('a matching recorded payment links without a second debit',()=>{
  const s=initial();
  s.recurring=[bill()];
  const t=tx('bill',9000,{date:day(-1)});
  editTransaction(s,t);
  recordBill(s,'rent',date,t,true);
  assert.equal(net(s.balances),-9000);
  assert.equal(validate(s).transactions.length,1);
  assert.equal(spendingPlan(s).due,0);
});

test('event budgets activate in the plan window, use tagged expenses and release unused money',()=>{
  const s=initial();
  s.balances.revolut=14000;
  s.events.push({id:'dinner',name:'Dinner',start:date,end:day(1),limit:6500});
  assert.equal(spendingPlan(s,day(-7)).eventReserve,0);
  assert.equal(spendingPlan(s).free,7500);
  editTransaction(s,tx('food',4000,{eventId:'dinner'}));
  assert.equal(spendingPlan(validate(s)).free,7500);
  assert.equal(eventTotals(s)[0].left,2500);
  assert.equal(spendingPlan(s,day(2)).free,10000);
  editTransaction(s,tx('food',7200,{eventId:'dinner'}));
  assert.equal(spendingPlan(s).free,6800);
  for (const changes of [{date:day(-1)},{account:'boi'},{category:'Fuel'},{eventId:'gone'}]) {
    const copy=structuredClone(s);
    Object.assign(copy.transactions[0],changes);
    assert.throws(()=>validate(copy),/Event/);
  }
  editTransaction(s,null,'food');
  assert.equal(spendingPlan(s).free,7500);
});

test('adaptive allocation keeps saved percentages when possible and covers near-term needs first',()=>{
  const s=initial();
  s.goals=[goal()];
  const targets=new Map([['trip',3000]]);
  assert.deepEqual(suggestion(s,20000,date,targets).weights,s.allocation);
  s.preferences.buffer=11000;
  s.events.push({id:'event',name:'Dinner',start:date,end:date,limit:2000});
  for (const value of [1,9,100,10001,13000,16000,20000,53141,200000]) {
    const offer=suggestion(s,value,date,targets);
    const parts=split(value,offer.weights);
    assert.equal(sum(Object.values(parts)),value);
    assert.ok(parts.revolut>=Math.min(13000,value));
    assert.ok(parts.vault>=Math.min(3000,Math.max(0,value-13000)));
  }
  assert.equal(suggestion(s,10000,date,targets).shortfall,6000);
  assert.equal(net(s.balances),0);
});

test('review suggestions need selection and keep reimbursements separate from income',()=>{
  const s=initial();
  for (const t of [
    tx('a',1250,{category:'Other',note:'Bet'}),
    tx('b',1250,{category:'Other',note:'Bet'}),
    tx('c',1400,{type:'income',source:'other',note:'Paid back for lift'}),
    tx('d',400,{type:'income',source:'other',note:'Birthday gift'}),
  ]) editTransaction(s,t);
  const before=structuredClone(s);
  const {suggestions,duplicates}=findChecks(s);
  assert.deepEqual(s,before);
  assert.equal(duplicates.length,1);
  assert.equal(suggestions.length,4);
  applyChecks(s,suggestions,duplicates);
  const checked=validate(s);
  assert.deepEqual(checked.balances,before.balances);
  assert.equal(checked.transactions.length,4);
  assert.equal(findChecks(checked).duplicates.length,0);
  const totals=monthly(checked,date.slice(0,7));
  assert.equal(totals.income,400);
  assert.equal(totals.reimbursements,1400);
  assert.equal(totals.categories.get('Betting'),2500);
  const r=reviewData(checked);
  assert.equal(r.retained,-700);
  assert.equal(r.other,400);
  assert.equal(r.reimbursements,1400);
});

test('weekly review uses inclusive days, full previous period and ignores transfers and adjustments',()=>{
  const s=initial();
  s.transactions=[tx('a',1400,{date:day(-7)}),tx('b',1000,{date:day(-6)}),tx('c',200),
    tx('d',5000,{type:'transfer',to:'boi'}),tx('e',5000,{type:'adjustment'})];
  const r=reviewData(s);
  assert.equal(r.previous,1400);
  assert.equal(r.spent,1200);
  assert.equal(r.noSpend,5);
  assert.equal(r.daily[0].spent,1000);
  assert.equal(r.daily[6].spent,200);
  assert.equal(reviewData(s,30).spent,2600);
  assert.throws(()=>reviewData(s,90));
});

test('fuel forecast waits for distinct fill dates and never creates an expense',()=>{
  const s=initial();
  s.transactions=[tx('1',1200,{category:'Fuel',date:day(-10)}),tx('2',1800,{category:'Fuel',date:day(-6)})];
  assert.equal(fuelPattern(s).estimate,null);
  s.transactions.push(tx('3',1500,{category:'Fuel',date:day(-2)}));
  assert.deepEqual(fuelPattern(s),{average:1500,interval:4,estimate:day(2),month:11414,count:3});
  assert.equal(net(s.balances),0);
});

test('rejecting an unaffordable goal reservation leaves the pay and preferences unchanged',()=>{
  const s=tripPlan();
  s.balances.vault=-200;
  const before=structuredClone(s);
  assert.throws(()=>recordPay(s,wage('p2',date),{goalId:'trip',amount:4000,nextPay:day(7)}),/unreserved/);
  assert.deepEqual(s,before);
});

test('emergency savings can be replenished after spending and planned goals keep their progress',()=>{
  const s=tripPlan(), g=s.goals[0];
  g.target=3600;
  g.kind='emergency';
  g.deadline=null;
  editTransaction(s,tx('repair',2200,{account:'vault',goalId:g.id}));
  const funds=goalFunds(s,g);
  assert.equal(funds.remaining,2200);
  assert.equal(funds.held,1400);
  assert.equal(goalFunds(s,g,day(-1)).remaining,0);
  assert.equal(goalFunds(s,{...g,kind:'standard'}).remaining,0);
  assert.equal(suggestion(s,20000,date).goalGap,1800);
  recordPay(s,wage('p2',date),{goalId:g.id,amount:2200});
  assert.equal(goalFunds(validate(s),g).held,3600);
  assert.equal(goalFunds(s,g).remaining,0);
  assert.equal(reserved(s,g.account),3600);
});

test('calendar includes one-day events once and handles month boundaries without posting an expense',()=>{
  const s=initial();
  s.events=[
    {id:'a',name:'Day out',start:'2025-01-30',end:'2025-01-30',limit:2000},
    {id:'b',name:'Trip',start:'2025-01-31',end:'2025-02-02',limit:5000},
  ];
  const january=calendarEvents(s,'2025-01');
  assert.equal(january.get('2025-01-30').length,1);
  assert.equal(january.get('2025-01-31')[0].amount,5000);
  assert.equal(calendarEvents(s,'2025-02').get('2025-02-02')[0].detail,'Event ends');
  assert.equal(s.transactions.length,0);
});

test('what-if reserves bills and events before goal deposits and leaves the ledger alone',()=>{
  const s=initial();
  s.balances.revolut=12000;
  s.goals.push(goal());
  s.events.push({id:'day',name:'Day out',start:date,end:day(1),limit:2000});
  s.recurring.push({...bill(),amount:3000});
  const before=structuredClone(s);
  const input={end:day(6),pay:20000,count:1,weekly:3500,purchase:1000,goalId:'trip'};
  assert.deepEqual(scenario(s,input),{deposit:1000,gap:29000,invested:2000,free:11500,shortfall:0});
  assert.deepEqual(scenario(s,{...input,count:0}),{deposit:0,gap:30000,invested:0,free:2500,shortfall:0});
  assert.equal(scenario(s,{...input,count:0,purchase:8000}).shortfall,4500);
  assert.throws(()=>scenario(s,{...input,count:53}));
  assert.throws(()=>scenario(s,{...input,end:day(-1)}));
  assert.deepEqual(s,before);
});

test('monthly and annual recaps separate wages, reimbursements, transfers and balance corrections',()=>{
  const s=initial();
  for(const t of [
    wage('a','2024-12-31',5000),
    wage('b','2025-01-02',10000),
    tx('c',2000,{date:'2025-02-01',type:'income',source:'reimbursement'}),
    tx('d',8000,{date:'2025-02-02'}),
    tx('e',900,{date:'2025-02-02',type:'transfer',to:'boi'}),
    tx('f',1000,{date:'2025-02-05',type:'adjustment'}),
    tx('g',3000,{date:'2025-02-07'}),
  ]) editTransaction(s,t);
  const end='2025-02-06';
  const year=recapData(s,'2025',end);
  assert.equal(year.wages,10000);
  assert.equal(year.income,10000);
  assert.equal(year.flow,4000);
  assert.equal(year.paidBack,2000);
  assert.equal(year.closing,10000);
  assert.equal(year.change,5000);
  assert.equal(year.days,1);
  assert.equal(year.best.id,'2025-01');
  const feb=recapData(s,'2025-02',end);
  assert.equal(feb.flow,-6000);
  assert.equal(feb.saved,900);
  assert.equal(feb.largest.id,'d');
  assert.throws(()=>recapData(s,'2025-03',end));
});

test('plan check excludes missing measures and waits for enough history',()=>{
  const s=initial();
  assert.equal(planScore(s).score,null);
  assert.ok(planScore(s).checks.every(c=>c.ratio===null));
  for (const n of [-21,-14,-7]) editTransaction(s,wage(String(n),day(n)));
  s.goals=[{...goal(),kind:'emergency',target:10000,contributions:[{id:'one',date,amount:5000}]}];
  s.budgets=[{category:'Travel',amount:2000}];
  assert.equal(planScore(s).count,3);
  assert.equal(planScore(s).score,null);
  s.historyStart=day(-30);
  assert.equal(planScore(s).score,82);
  editTransaction(s,tx('ticket',4000));
  assert.equal(planScore(s).score,54);
});

test('local history survives refresh, rejects a stale ledger and clears on restore',()=>{
  const first=initial();
  const local=disk(JSON.stringify(first));
  const store=open(local);
  const next=structuredClone(first);
  editTransaction(next,wage('p',date));
  store.write(next);
  const entry={message:'Pay recorded',time:'18:00',previous:first};
  store.saveHistory([entry]);
  assert.deepEqual(open(local).history(),[entry]);
  const raw=local.getItem(KEY);
  local.setItem(KEY,JSON.stringify(first));
  assert.deepEqual(open(local).history(),[]);
  assert.throws(()=>store.write(next),/another tab/);
  local.setItem(KEY,raw);
  store.write(first,true);
  assert.deepEqual(open(local).history(),[]);
  assert.equal(store.previousBackup(),raw);
});

test('protected JSON restores Unicode text and rejects a wrong passphrase',async()=>{
  const state=tripPlan();
  state.goals[0].name='Cáca € ✈';
  const passphrase='a synthetic test secret';
  await assert.rejects(protectBackup(state,'short'),/12 characters/);
  const envelope=JSON.parse(JSON.stringify(await protectBackup(state,passphrase)));
  assert.equal(isProtected(envelope),true);
  assert.equal(isProtected(state),false);
  assert.equal(JSON.stringify(envelope).includes(state.goals[0].name),false);
  await assert.rejects(readProtected(envelope,'different secret'),/No records were changed/);
  assert.deepEqual(validate(await readProtected(envelope,passphrase)),validate(state));
});
