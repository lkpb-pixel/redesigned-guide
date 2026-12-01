import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBillCategory, displayBillCategory } from '../finance-core.mjs';
import { filterTransactions } from '../core.mjs';

test('recognizes household, market, phone, internet, streaming and car bills', () => {
 for (const [name, category] of [
  ['ENERGIA CASA RUA 03','Moradia'],['FORNECIMENTO ÁGUA HIDROFORT','Moradia'],
  ['PLANO CLARO LK - INCLUSO 5 STREAMINGS','Telefonia'],
  ['FEIRA SUPERMERCADO FAMILIA','Mercado'],['INTERNET CDINET','Internet'],
  ['Netflix','Assinaturas'],['FINANCIAMENTO VEICULO','Veículos'],
  ['Despesa sem detalhes','Gasto fixo']
 ]) assert.equal(detectBillCategory(name),category,name);
});
test('legacy Casa recurring bills are classified without modifying original records', () => {
 const t={recurring_bill_id:'b1',category:'Casa',description:'FEIRA SUPERMERCADO'};
 assert.equal(displayBillCategory(t),'Mercado');
 assert.equal(t.category,'Casa');
 assert.equal(displayBillCategory({category:'Casa',description:'Mercado'}),'Casa');
 assert.equal(displayBillCategory({...t,category:'Personalizada'}),'Personalizada');
});
test('fixed expense filter includes all recurring bills, not ordinary expenses', () => {
 const rows=[{id:'1',recurring_bill_id:'b',category:'Mercado'},{id:'2',category:'Mercado'}];
 assert.deepEqual(filterTransactions(rows,{category:'__fixed__'}).map(t=>t.id),['1']);
});
