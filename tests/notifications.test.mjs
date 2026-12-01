import test from 'node:test';
import assert from 'node:assert/strict';
import { incomeProgress, buildAlerts } from '../finance-core.mjs';
const today='2026-12-10';
const bill=(id,date,status='pending',category='Internet')=>({id,description:category,category,kind:'expense',amount:100,occurred_on:date,payment_status:status,recurring_bill_id:id});
test('income forecast is not added to actual income',()=>{
 assert.deepEqual(incomeProgress(8000,5000),{planned:8000,received:5000,remaining:3000,percent:62.5});
 assert.deepEqual(incomeProgress(8000,9000),{planned:8000,received:9000,remaining:0,percent:112.5});
 assert.equal(incomeProgress(0,1000).percent,null);
});
test('alerts exclude paid and consumption forecasts, include only due and overdue obligations',()=>{
 const rows=[bill('a','2026-12-13'),bill('b','2026-12-11'),bill('c',today),bill('d','2026-12-09'),bill('e','2026-12-14'),bill('f',today,'paid'),bill('g',today,'pending','Mercado'),{id:'p',kind:'expense',amount:200,description:'Boleto',account:'Boleto',occurred_on:today,payment_status:'pending',installment_total:3}];
 const alerts=buildAlerts(rows,[],today,{});
 assert.deepEqual(alerts.filter(a=>a.type==='due').map(a=>a.id).sort(),['a','b','c','d','p']);
 assert.equal(alerts.find(a=>a.id==='a').days,3);
});
test('budget alert uses actual spending and one threshold per category',()=>{
 const rows=[bill('g',today,'pending','Mercado'),{id:'x',kind:'expense',amount:85,category:'Mercado',occurred_on:today}];
 const a=buildAlerts(rows,[],today,{}).find(a=>a.type==='budget');
 assert.equal(a.threshold,80);
 rows[1].amount=120;
 assert.equal(buildAlerts(rows,[],today,{}).find(a=>a.type==='budget').threshold,100);
});
test('alert for payment completed today is separate from pending obligations',()=>{
 const alerts=buildAlerts([{...bill('a',today,'paid'),paid_on:today}],[],today,{});
 assert.equal(alerts.filter(a=>a.type==='paid').length,1);
 assert.equal(alerts.filter(a=>a.type==='due').length,0);
});
