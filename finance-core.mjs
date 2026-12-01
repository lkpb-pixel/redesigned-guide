const sum=rows=>Math.round(rows.reduce((s,t)=>s+Math.round(Number(t.amount||0)*100),0))/100;
const monthOf=t=>String(t.occurred_on).slice(0,7);
export function paymentLabel(t,today){return t.payment_status==='paid'?'Paga':t.occurred_on<today?'Atrasada':'Pendente';}
export function visibleBills(transactions,month){
 return transactions.filter(t=>!t.deleted_at&&t.recurring_bill_id&&!isConsumptionBudget(t)&&(monthOf(t)===month||(monthOf(t)<month&&(t.payment_status!=='paid'||String(t.paid_on).slice(0,7)===month)))).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on));
}
export function monthlySummary(transactions,plan,month,accounts=[]){
 const budgets=consumptionBudgets(transactions,month,accounts);
 const categoryRemaining=sum(budgets.filter(b=>b.category!=='Cartão de crédito').map(b=>({amount:b.remaining})));
 const specificCardRemaining=sum(budgets.filter(b=>b.category==='Cartão de crédito'&&b.account_id).map(b=>({amount:b.remaining})));
 const generalCardRemaining=budgets.find(b=>b.category==='Cartão de crédito'&&!b.account_id)?.remaining||0;
 const consumptionRemaining=Math.max(categoryRemaining,specificCardRemaining,generalCardRemaining);
 const active=transactions.filter(t=>!t.deleted_at&&!isConsumptionBudget(t));
 const current=active.filter(t=>monthOf(t)===month);
 const expenses=current.filter(t=>t.kind==='expense');
 const fixed=sum(expenses.filter(t=>t.recurring_bill_id));
 const installments=sum(expenses.filter(t=>!t.recurring_bill_id&&t.installment_total>1));
 const variable=sum(expenses.filter(t=>!t.recurring_bill_id&&!(t.installment_total>1)));
 const prior=active.filter(t=>(t.recurring_bill_id||isDeferredExpense(t,accounts))&&monthOf(t)<month);
 const overdue=sum(prior.filter(t=>t.payment_status!=='paid'));
 const carriedPayments=sum(prior.filter(t=>t.payment_status==='paid'&&String(t.paid_on).slice(0,7)===month));
 const income=sum(current.filter(t=>t.kind==='income'));
 const expectedIncome=Math.max(Number(plan.monthly_income||0),income);
 const committed=Math.round((fixed+installments+variable+overdue+carriedPayments+consumptionRemaining)*100)/100;
 const reserve=Number(plan.protected_reserve||0);
 return {fixed,installments,variable,consumptionRemaining,overdue,carriedPayments,income,expectedIncome,committed,reserve,balance:Math.round((expectedIncome-committed-reserve)*100)/100};
}
export function validMonth(value){return /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(value);}
export const emptyPlan=()=>({monthly_income:0,monthly_budget:0,protected_reserve:0,large_purchase_alert:300});

export const billCategories=['Moradia','Mercado','Telefonia','Internet','Assinaturas','Veículos','Combustível','Saúde','Educação','Seguros','Restaurante','Lazer','Trabalho','Cartão de crédito','Gasto fixo'];
export function detectBillCategory(name){
 const text=String(name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const rules=[
  ['Cartão de crédito',/\b(cartao(?: de credito)?|fatura)\b/],
  ['Mercado',/\b(feira|supermercado|mercado|atacadao|hortifruti|mercearia)\b/],
  ['Internet',/\b(internet|fibra|banda larga|cdinet)\b/],
  ['Telefonia',/\b(claro|vivo|tim|oi|telefonia|celular|telefone)\b/],
  ['Assinaturas',/\b(netflix|streaming[s]?|spotify|prime video|disney|assinatura[s]?|hbo|max)\b/],
  ['Combustível',/\b(combustivel|gasolina|diesel|etanol|posto)\b/],
  ['Seguros',/\b(seguro[s]?|seguradora)\b/],
  ['Veículos',/\b(carro[s]?|veiculo[s]?|moto[s]?|ipva|licenciamento|automovel|oficina)\b/],
  ['Saúde',/\b(farmacia|medico|medicamento[s]?|consulta|plano de saude|odontologico|dentista)\b/],
  ['Educação',/\b(escola|creche|faculdade|curso|mensalidade escolar)\b/],
  ['Moradia',/\b(energia|luz|agua|hidrofort|aluguel|condominio|iptu|gas|moradia|casa)\b/],
  ['Restaurante',/\b(restaurante|ifood|lanche|pizza)\b/],
  ['Lazer',/\b(lazer|cinema|academia|viagem)\b/],
  ['Trabalho',/\b(trabalho|obra|escritorio|empresa|ferramenta)\b/]
 ];
 return rules.find(([,pattern])=>pattern.test(text))?.[0]||'Gasto fixo';
}
export function displayBillCategory(transaction){
 if(!transaction.recurring_bill_id)return transaction.category||'Outros';
 return !transaction.category||transaction.category==='Casa'||transaction.category==='Gasto fixo'
  ?detectBillCategory(transaction.description):transaction.category;
}

export function isConsumptionBudget(t){
 return !!t.recurring_bill_id&&t.payment_status!=='paid'&&['Mercado','Combustível','Cartão de crédito'].includes(displayBillCategory(t));
}
export function isCreditExpense(t,accounts=[]){
 if(t.account_id)return accounts.some(a=>a.id===t.account_id&&a.kind==='card');
 return /\b(cart[aã]o|cr[eé]dito)\b/i.test(t.account||'');
}
export function isDeferredExpense(t,accounts=[]){
 return t.kind==='expense'&&!t.recurring_bill_id&&(Number(t.installment_total)>1||isCreditExpense(t,accounts)||/promiss[oó]ria|boleto|credi[aá]rio/i.test(t.account||''));
}
export function consumptionBudgets(transactions,month,accounts=[]){
 const current=transactions.filter(t=>!t.deleted_at&&t.kind==='expense'&&monthOf(t)===month);
 const groups=new Map();
 for(const t of current.filter(isConsumptionBudget)){
  const category=displayBillCategory(t);
  const account_id=category==='Cartão de crédito'?t.account_id||null:null;
  const key=category+'|'+(account_id||'');
  if(!groups.has(key))groups.set(key,{category,account_id,planned:0});
  groups.get(key).planned+=Math.round(Number(t.amount||0)*100);
 }
 const actual=current.filter(t=>!isConsumptionBudget(t));
 return [...groups.values()].map(g=>{
  const spent=sum(actual.filter(t=>g.category==='Cartão de crédito'?
   isCreditExpense(t,accounts)&&(!g.account_id||t.account_id===g.account_id):
   displayBillCategory(t)===g.category));
  const planned=g.planned/100,remaining=Math.max(0,Math.round((planned-spent)*100)/100),over=Math.max(0,Math.round((spent-planned)*100)/100);
  return {...g,planned,spent,remaining,over};
 });
}
export function installmentDebts(transactions,accounts=[]){
 return transactions.filter(t=>!t.deleted_at&&isDeferredExpense(t,accounts)&&t.payment_status==='pending')
 .sort((a,b)=>String(a.occurred_on).localeCompare(String(b.occurred_on)));
}
export function paymentMethod(text){
 const t=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/\bpromissoria[s]?\b/.test(t))return 'Promissória';
 if(/\bboleto[s]?\b/.test(t))return 'Boleto';
 if(/\bcrediario\b/.test(t))return 'Crediário';
 if(/\b(credito|cartao)\b/.test(t)&&!/\bdebito\b/.test(t))return 'Cartão de crédito';
 return '';
}
