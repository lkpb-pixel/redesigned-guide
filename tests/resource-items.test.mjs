import test from 'node:test';
import assert from 'node:assert/strict';
import { resourceSummary } from '../finance-core.mjs';
test('partial amounts, unknown debts and projected coverage',()=>{
 const rows=[{kind:'receivable',amount:67000,settled_amount:5000},{kind:'debt',amount:60700,settled_amount:1000},{kind:'debt',amount:null,settled_amount:0}];
 assert.deepEqual(resourceSummary(rows),{receivables:62000,debts:59700,received:5000,paid:1000,unknownDebts:1,unknownReceivables:0,projectedDifference:2300});
});
test('fully settled items have zero pending balance',()=>{
 assert.equal(resourceSummary([{kind:'debt',amount:100,settled_amount:100}]).debts,0);
});
