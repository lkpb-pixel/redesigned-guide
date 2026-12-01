import test from 'node:test';
import assert from 'node:assert/strict';
import { futureProjectSummary } from '../finance-core.mjs';
test('unknown prices and cancelled projects are not assumed to be zero-cost commitments',()=>{
 const rows=[{amount:100,status:'pending'},{amount:null,status:'pending'},{amount:200,status:'approved'},{amount:50,status:'in_progress'},{amount:500,status:'completed'},{amount:900,status:'cancelled'}];
 assert.deepEqual(futureProjectSummary(rows),{pending:100,approved:250,unknown:1,openTotal:350,completed:500});
});
