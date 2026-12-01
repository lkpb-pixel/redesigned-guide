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

export const billCategories=['Moradia','Mercado','Telefonia','Internet','Assinaturas','Veículos','Combustível','Saúde','Educação','Seguros','Restaurante','Lazer','Trabalho','Gasto fixo'];
export function detectBillCategory(name){
 const text=String(name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const rules=[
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
 return !transaction.category||transaction.category==='Casa'
  ?detectBillCategory(transaction.description):transaction.category;
}
