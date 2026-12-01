import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySummary, fundingSource, overduePlanRows } from '../finance-core.mjs';
const expense=(id,amount,date='2026-12-10',source='salary',extra={})=>({id,kind:'expense',amount,occurred_on:date,funding_source:source,...extra});
const income=(id,amount,source='salary')=>({id,kind:'income',amount,occurred_on:'2026-12-05',funding_source:source});
const plan={monthly_income:5000,other_income:2000,protected_reserve:500};
test('other commitments do not reduce the salary budget and income is not duplicated',()=>{
 const rows=[income('s',4500),income('o',1000,'other'),expense('a',2000),expense('b',2500,'2026-12-10','other')];
 const s=monthlySummary(rows,plan,'2026-12');
 assert.equal(s.salary.balance,2500);
 assert.equal(s.other.balance,-500);
 assert.equal(s.expectedIncome,7000);
 assert.equal(s.income,5500);
 assert.equal(s.balance,2000);
});
test('past pending debt scheduled in January is not reserved in December, retains original due date',()=>{
 const old=expense('a',1200,'2026-11-15','other',{recurring_bill_id:'a',payment_status:'pending',planned_payment_month:'2027-01-01',description:'Dívida'});
 assert.equal(monthlySummary([old],plan,'2026-12').other.committed,0);
 assert.equal(monthlySummary([old],plan,'2027-01').other.committed,1200);
 assert.equal(monthlySummary([old],plan,'2026-12').overdue,1200);
 assert.equal(overduePlanRows([old],'2026-12-01')[0].occurred_on,'2026-11-15');
});
test('paid overdue debt is counted in actual payment month, not scheduled month',()=>{
 const old=expense('a',1200,'2026-11-15','other',{recurring_bill_id:'a',payment_status:'paid',paid_on:'2026-12-15',planned_payment_month:'2027-01-01'});
 assert.equal(monthlySummary([old],plan,'2026-12').other.committed,1200);
 assert.equal(monthlySummary([old],plan,'2027-01').other.committed,0);
 assert.equal(overduePlanRows([old],'2027-01-01').length,0);
});
test('legacy rows keep salary default; unplanned overdue remains committed',()=>{
 const old=expense('a',100,'2026-11-15',undefined,{recurring_bill_id:'a',payment_status:'pending'});
 assert.equal(fundingSource({}), 'salary');
 assert.equal(monthlySummary([old],plan,'2026-12').salary.committed,100);
});
test('category consumption offsets only the source to which the spend belongs',()=>{
 const rows=[expense('a',300,'2026-12-01','salary',{recurring_bill_id:'a',category:'Mercado',payment_status:'pending'}),expense('b',100,'2026-12-02','other',{category:'Mercado'})];
 const s=monthlySummary(rows,plan,'2026-12');
 assert.equal(s.salary.committed,300);assert.equal(s.other.committed,100);
});
