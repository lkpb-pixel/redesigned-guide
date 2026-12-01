import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySummary, visibleBills, paymentLabel } from '../finance-core.mjs';
const bill=(id,date,amount,status='pending',paid_on=null)=>({id,occurred_on:date,amount,kind:'expense',recurring_bill_id:'b'+id,payment_status:status,paid_on});
test('unpaid prior bills carry forward once without mutating dates',()=>{
 const rows=[bill('1','2026-11-10',100),bill('2','2026-12-10',100)];
 const s=monthlySummary(rows,{monthly_income:1000,protected_reserve:200},'2026-12');
 assert.equal(s.overdue,100);assert.equal(s.fixed,100);assert.equal(s.balance,600);
 assert.deepEqual(visibleBills(rows,'2026-12').map(x=>x.id),['1','2']);
 assert.equal(rows[0].occurred_on,'2026-11-10');
 assert.equal(paymentLabel(rows[0],'2026-12-01'),'Atrasada');
});
test('settling prior bill removes pending balance but counts payment once in payment month',()=>{
 const rows=[bill('1','2026-11-10',100,'paid','2026-12-01'),bill('2','2026-12-10',100)];
 const s=monthlySummary(rows,{monthly_income:1000},'2026-12');
 assert.equal(s.overdue,0);assert.equal(s.carriedPayments,100);assert.equal(s.balance,800);
 assert.equal(monthlySummary(rows,{},'2027-01').committed,100); // December remains unpaid.
});
test('plans isolate months and do not double count fixed bills and installments',()=>{
 const rows=[bill('1','2026-12-10',100),{kind:'expense',amount:50,occurred_on:'2026-12-12',installment_total:3},{kind:'expense',amount:20,occurred_on:'2026-12-15'},{kind:'income',amount:500,occurred_on:'2026-12-01'},bill('2','2027-01-10',300)];
 const s=monthlySummary(rows,{monthly_income:1000,protected_reserve:100},'2026-12');
 assert.equal(s.fixed,100);assert.equal(s.installments,50);assert.equal(s.variable,20);assert.equal(s.committed,170);assert.equal(s.balance,730);
 assert.equal(monthlySummary(rows,{},'2027-01').fixed,300);
});
test('deleted entries are excluded and overdue remains pending until marked paid',()=>{
 const rows=[{...bill('1','2026-11-10',100),deleted_at:'x'},bill('2','2026-11-15',250)];
 assert.equal(monthlySummary(rows,{},'2027-01').overdue,250);
 assert.equal(paymentLabel(rows[1],'2026-11-15'),'Pendente');
 assert.equal(paymentLabel({...rows[1],payment_status:'paid'},'2027-01-01'),'Paga');
});
