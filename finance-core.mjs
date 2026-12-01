const sum=rows=>Math.round(rows.reduce((s,t)=>s+Math.round(Number(t.amount||0)*100),0))/100;
const monthOf=t=>String(t.occurred_on).slice(0,7);
export function paymentLabel(t,today){return t.payment_status==='paid'?'Paga':t.occurred_on<today?'Atrasada':'Pendente';}
export function visibleBills(transactions,month){
 return transactions.filter(t=>!t.deleted_at&&t.recurring_bill_id&&(monthOf(t)===month||(monthOf(t)<month&&(t.payment_status!=='paid'||String(t.paid_on).slice(0,7)===month)))).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on));
}
export function monthlySummary(transactions,plan,month){
 const active=transactions.filter(t=>!t.deleted_at);
 const current=active.filter(t=>monthOf(t)===month);
 const expenses=current.filter(t=>t.kind==='expense');
 const fixed=sum(expenses.filter(t=>t.recurring_bill_id));
 const installments=sum(expenses.filter(t=>!t.recurring_bill_id&&t.installment_total>1));
 const variable=sum(expenses.filter(t=>!t.recurring_bill_id&&!(t.installment_total>1)));
 const prior=active.filter(t=>t.recurring_bill_id&&monthOf(t)<month);
 const overdue=sum(prior.filter(t=>t.payment_status!=='paid'));
 const carriedPayments=sum(prior.filter(t=>t.payment_status==='paid'&&String(t.paid_on).slice(0,7)===month));
 const income=sum(current.filter(t=>t.kind==='income'));
 const expectedIncome=Math.max(Number(plan.monthly_income||0),income);
 const committed=Math.round((fixed+installments+variable+overdue+carriedPayments)*100)/100;
 const reserve=Number(plan.protected_reserve||0);
 return {fixed,installments,variable,overdue,carriedPayments,income,expectedIncome,committed,reserve,balance:Math.round((expectedIncome-committed-reserve)*100)/100};
}
export function validMonth(value){return /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(value);}
export const emptyPlan=()=>({monthly_income:0,monthly_budget:0,protected_reserve:0,large_purchase_alert:300});
