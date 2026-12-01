import test from 'node:test';
import assert from 'node:assert/strict';
import { matchBillPayment } from '../finance-core.mjs';
const bill=(id,description,amount,occurred_on='2026-11-10',payment_status='pending',category='Casa')=>({id,description,amount,occurred_on,payment_status,category,kind:'expense',recurring_bill_id:id});
const date='2026-11-30';
test('payment of internet settles its existing bill, even without amount',()=>{
 const rows=[bill('i','Internet CDINET',100),bill('e','Energia elétrica',200)];
 assert.equal(matchBillPayment('paguei a internet 100',100,rows,date).bill.id,'i');
 assert.equal(matchBillPayment('pagamento internet',0,rows,date).bill.id,'i');
});
test('different amount, ambiguity, and already paid bill never silently create duplicate',()=>{
 const rows=[bill('i','Internet CDINET',100)];
 assert.equal(matchBillPayment('paguei internet 80',80,rows,date).status,'amount_mismatch');
 assert.equal(matchBillPayment('paguei internet 100',100,[...rows,bill('j','Internet fibra',100)],date).status,'ambiguous');
 assert.equal(matchBillPayment('paguei internet 100',100,[{...rows[0],payment_status:'paid'}],date).status,'already_paid');
});
test('does not confuse utility types, planned consumption or future bills',()=>{
 const rows=[bill('e','Energia',100),bill('i','Internet CDINET',100,'2026-12-10'),bill('m','Mercado',100)];
 assert.equal(matchBillPayment('paguei agua 100',100,rows,date).status,'none');
 assert.equal(matchBillPayment('paguei internet 100',100,rows,date).status,'none');
 assert.equal(matchBillPayment('paguei mercado 100',100,rows,date).status,'none');
 assert.equal(matchBillPayment('vou pagar energia 100',100,rows,date).status,'none');
 assert.equal(matchBillPayment('paguei energia 100',100,rows,date).bill.id,'e');
});
test('prior pending bill can be paid, but multiple periods require a choice',()=>{
 const old=bill('old','Internet CDINET',100,'2026-10-10');
 const current=bill('cur','Internet CDINET',100);
 assert.equal(matchBillPayment('paguei internet 100',100,[old],date).bill.id,'old');
 assert.equal(matchBillPayment('paguei internet 100',100,[old,current],date).status,'ambiguous');
});
