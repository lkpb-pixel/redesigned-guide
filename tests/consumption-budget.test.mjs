import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySummary, consumptionBudgets, visibleBills, isConsumptionBudget, installmentDebts, paymentMethod } from '../finance-core.mjs';
import { parseNaturalTransaction } from '../core.mjs';
const budget=(amount,month='2026-12',category='Mercado',id='b',account_id=null)=>({id,kind:'expense',recurring_bill_id:id,category,amount,account_id,occurred_on:month+'-12',payment_status:'pending'});
const spend=(amount,month='2026-12',category='Mercado',account_id=null)=>({kind:'expense',category,amount,account_id,occurred_on:month+'-03'});
const cards=[{id:'c',name:'Nubank crédito',kind:'card'},{id:'bank',name:'Nubank conta',kind:'bank'}];
test('partial spending offsets the planned amount without double counting',()=>{
 const rows=[budget(3000),spend(400),spend(250)];
 const s=monthlySummary(rows,{monthly_income:5000},'2026-12');
 assert.equal(s.committed,3000);assert.equal(s.balance,2000);
 assert.equal(s.fixed,0);assert.equal(s.variable,650);assert.equal(s.consumptionRemaining,2350);
 assert.equal(consumptionBudgets(rows,'2026-12')[0].remaining,2350);
 assert.equal(visibleBills(rows,'2026-12').length,0);
});
test('overspending is counted once and unused previous limits never become overdue',()=>{
 const rows=[budget(100,'2026-11'),budget(300,'2026-12'),spend(350),spend(80,'2026-11')];
 const s=monthlySummary(rows,{},'2026-12');
 assert.equal(s.committed,350);assert.equal(s.overdue,0);assert.equal(s.consumptionRemaining,0);
 assert.equal(consumptionBudgets(rows,'2026-12')[0].over,50);
});
test('multiple forecasts in one category use actual spending only once',()=>{
 const rows=[budget(100,'2026-12','Combustível','a'),budget(200,'2026-12','Combustível','b'),spend(120,'2026-12','Combustível'),spend(50)];
 assert.equal(monthlySummary(rows,{},'2026-12').committed,350);
 assert.equal(consumptionBudgets(rows,'2026-12')[0].remaining,180);
});
test('market purchase on credit counts toward both envelopes but expense is not duplicated',()=>{
 const rows=[budget(1000),budget(1500,'2026-12','Cartão de crédito','card','c'),spend(250,'2026-12','Mercado','c'),spend(100,'2026-12','Mercado','bank'),spend(200,'2026-12','Lazer','c')];
 const result=consumptionBudgets(rows,'2026-12',cards);
 assert.equal(result.find(x=>x.category==='Mercado').spent,350);
 assert.equal(result.find(x=>x.category==='Cartão de crédito').spent,450);
 const s=monthlySummary(rows,{},'2026-12',cards);
 assert.equal(s.variable,550);assert.equal(s.committed,1600);
});
test('generic card cap includes all cards and specific card cap excludes bank account spending',()=>{
 const rows=[budget(1000,'2026-12','Cartão de crédito'),spend(250,'2026-12','Mercado','c'),spend(100,'2026-12','Mercado','bank')];
 assert.equal(consumptionBudgets(rows,'2026-12',cards)[0].spent,250);
 assert.equal(monthlySummary(rows,{},'2026-12',cards).committed,1100);
});
test('ordinary fixed bills preserve payment status and legacy forecasts are detected',()=>{
 const ordinary=budget(100,'2026-11','Moradia');
 assert.equal(isConsumptionBudget(ordinary),false);
 assert.equal(isConsumptionBudget({...budget(100),category:'Casa',description:'Feira supermercado'}),true);
 assert.equal(monthlySummary([ordinary],{},'2026-12').overdue,100);
});
test('food and fuel text identify consumption categories',()=>{
 assert.equal(parseNaturalTransaction('gastei 80 na feira').category,'Mercado');
 assert.equal(parseNaturalTransaction('gastei 100 abastecimento').category,'Combustível');
 assert.equal(parseNaturalTransaction('gastei 70 no Mercado Pago').category,'Outros');
});

test('installment purchase recognizes total, number of payments and modality',()=>{
 const p=parseNaturalTransaction('comprei 1200 em 6 parcelas no boleto');
 assert.equal(p.amount,1200);assert.equal(p.installments,6);
 const p2=parseNaturalTransaction('comprei 6x de 200 na promissória');
 assert.equal(p2.amount,1200);assert.equal(p2.installments,6);
});

test('new installment debt status does not count paid or deleted entries and methods are detected',()=>{
 const a={...spend(100),account:'Promissória',installment_total:3,payment_status:'pending'};
 const b={...a,amount:50,payment_status:'paid',paid_on:'2026-12-01'};
 assert.equal(installmentDebts([a,b,{...a,deleted_at:'x'}]).length,1);
 assert.equal(paymentMethod('comprei em 3x na promissória'),'Promissória');
 assert.equal(paymentMethod('paguei no cartão de débito'),'');
 assert.equal(paymentMethod('comprei no boleto'),'Boleto');
});
test('old explicitly paid recurring expenses are preserved',()=>{
 const paid={...budget(300),payment_status:'paid',paid_on:'2026-12-01'};
 assert.equal(isConsumptionBudget(paid),false);
 assert.equal(monthlySummary([paid],{},'2026-12').fixed,300);
});
