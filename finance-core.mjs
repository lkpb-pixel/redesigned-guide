const sum=rows=>Math.round(rows.reduce((s,t)=>s+Math.round(Number(t.amount||0)*100),0))/100;
const monthOf=t=>String(t.occurred_on).slice(0,7);
export function paymentLabel(t,today){return t.payment_status==='paid'?'Paga':t.occurred_on<today?'Atrasada':'Pendente';}
export function visibleBills(transactions,month){
 return transactions.filter(t=>!t.deleted_at&&t.recurring_bill_id&&!isConsumptionBudget(t)&&(monthOf(t)===month||(monthOf(t)<month&&(t.payment_status!=='paid'||String(t.paid_on).slice(0,7)===month)))).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on));
}
function sourceSummary(transactions,plan,month,accounts=[]){
 const budgets=consumptionBudgets(transactions,month,accounts);
 const categoryRemaining=sum(budgets.filter(b=>b.category!=='Cartão de crédito').map(b=>({amount:b.remaining})));
 const specificCardRemaining=sum(budgets.filter(b=>b.category==='Cartão de crédito'&&b.account_id).map(b=>({amount:b.remaining})));
 const generalCardRemaining=budgets.find(b=>b.category==='Cartão de crédito'&&!b.account_id)?.remaining||0;
 const consumptionRemaining=Math.max(categoryRemaining,specificCardRemaining,generalCardRemaining);
 const active=transactions.filter(t=>!t.deleted_at&&!isConsumptionBudget(t));
 const current=active.filter(t=>monthOf(t)===month);
 const expenses=current.filter(t=>t.kind==='expense'&&!(t.payment_status==='pending'&&plannedMonth(t)>month));
 const fixed=sum(expenses.filter(t=>t.recurring_bill_id));
 const installments=sum(expenses.filter(t=>!t.recurring_bill_id&&t.installment_total>1));
 const variable=sum(expenses.filter(t=>!t.recurring_bill_id&&!(t.installment_total>1)));
 const prior=active.filter(t=>(t.recurring_bill_id||isDeferredExpense(t,accounts))&&monthOf(t)<month);
 const overdue=sum(prior.filter(t=>t.payment_status!=='paid'));
 const scheduledOverdue=sum(prior.filter(t=>t.payment_status!=='paid'&&(!plannedMonth(t)||plannedMonth(t)<=month)));
 const carriedPayments=sum(prior.filter(t=>t.payment_status==='paid'&&String(t.paid_on).slice(0,7)===month));
 const income=sum(current.filter(t=>t.kind==='income'));
 const expectedIncome=Math.max(Number(plan.monthly_income||0),income);
 const committed=Math.round((fixed+installments+variable+scheduledOverdue+carriedPayments+consumptionRemaining)*100)/100;
 const reserve=Number(plan.protected_reserve||0);
 return {fixed,installments,variable,consumptionRemaining,overdue,scheduledOverdue,carriedPayments,income,expectedIncome,committed,reserve,balance:Math.round((expectedIncome-committed-reserve)*100)/100};
}
export function validMonth(value){return /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(value);}
export const emptyPlan=()=>({monthly_income:0,other_income:0,monthly_budget:0,protected_reserve:0,large_purchase_alert:300});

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

const paymentText=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function isExplicitBillPayment(text){
 const s=paymentText(text).trim();
 return /\b(paguei|pagamento|quitei|quitacao|liquidei)\b/.test(s)
 &&!/\b(nao|vou|preciso|devo|agendar|agendei|parcial|adiantamento)\b/.test(s)
 &&!/\b\d+\s*(?:x\b|parcelas?\b|vezes\b)/.test(s);
}
const utilityKind=s=>{
 const t=paymentText(s);
 if(/\b(internet|fibra|banda larga|cdinet)\b/.test(t))return 'internet';
 if(/\b(energia|luz|eletricidade|energisa)\b/.test(t))return 'energia';
 if(/\b(agua|hidrofort|saneamento)\b/.test(t))return 'agua';
 if(/\b(aluguel|locacao)\b/.test(t))return 'aluguel';
 if(/\b(condominio)\b/.test(t))return 'condominio';
 if(/\b(celular|telefonia|telefone|plano claro|plano vivo|plano tim)\b/.test(t))return 'telefonia';
 return '';
};
function paymentTokens(s){
 return paymentText(s).match(/[a-z]+/g)?.filter(w=>w.length>=3&&!['paguei','pagamento','quitei','quitacao','liquidei','conta','boleto','pelo','pela','para','com','pix','cartao','credito','debito','dinheiro','mes','hoje','ontem','reais','valor','banco','nubank','inter','referente','deste','desse'].includes(w))||[];
}
export function matchBillPayment(text,amount,transactions,date){
 if(!isExplicitBillPayment(text)||!validMonth(String(date).slice(0,7)))return {status:'none'};
 const month=String(date).slice(0,7),tokens=paymentTokens(text),kind=utilityKind(text);
 const matching=transactions.filter(t=>{
  if(t.deleted_at||t.kind!=='expense'||!t.recurring_bill_id||isConsumptionBudget(t)||monthOf(t)>month)return false;
  if(t.payment_status==='paid'&&monthOf(t)!==month&&String(t.paid_on).slice(0,7)!==month)return false;
  const billKind=utilityKind(t.description),billTokens=paymentTokens(t.description);
  if(kind&&billKind&&kind!==billKind)return false;
  if(kind&&kind===billKind){
   const detail=tokens.filter(w=>!['internet','fibra','banda','larga','energia','luz','eletricidade','agua','aluguel','locacao','condominio','celular','telefonia','telefone','plano'].includes(w));
   return !detail.length||detail.some(w=>billTokens.includes(w));
  }
  return tokens.length>0&&tokens.every(w=>billTokens.includes(w));
 });
 if(!matching.length)return {status:'none'};
 const exact=amount>0?matching.filter(t=>Math.round(Number(t.amount)*100)===Math.round(Number(amount)*100)):matching;
 if(!exact.length)return {status:'amount_mismatch',candidates:matching};
 if(exact.length!==1)return {status:'ambiguous',candidates:exact};
 const bill=exact[0];
 return {status:bill.payment_status==='paid'?'already_paid':'match',bill};
}

export function incomeProgress(planned,received){
 planned=Math.max(0,Number(planned)||0);received=Math.max(0,Number(received)||0);
 return {planned,received,remaining:Math.max(0,Math.round((planned-received)*100)/100),percent:planned?Math.round(received/planned*1000)/10:null};
}
export function buildAlerts(transactions,accounts,today,settings={}){
 const alerts=[],month=String(today).slice(0,7),now=Date.parse(today+'T00:00:00Z');
 if(!Number.isFinite(now))return alerts;
 for(const t of transactions){
  if(t.deleted_at||t.kind!=='expense'||isConsumptionBudget(t))continue;
  const label=t.description||t.category||'Despesa';
  const obligation=t.recurring_bill_id||isDeferredExpense(t,accounts);
  if(obligation&&t.payment_status==='pending'){
   const days=Math.round((Date.parse(t.occurred_on+'T00:00:00Z')-now)/86400000);
   if(days<0||days===0||days===1||days===3)alerts.push({type:'due',id:t.id,days,title:days<0?'Conta atrasada':days===0?'Vence hoje':days===1?'Vence amanhã':'Vence em 3 dias',detail:label,amount:Number(t.amount),key:'due:'+t.id+':'+today});
  }
  if(obligation&&t.payment_status==='paid'&&t.paid_on===today)alerts.push({type:'paid',id:t.id,title:'Pagamento confirmado',detail:label,amount:Number(t.amount),key:'paid:'+t.id+':'+today});
  if(!t.recurring_bill_id&&t.occurred_on===today&&Number(settings.large_purchase_alert)>0&&Number(t.amount)>=Number(settings.large_purchase_alert))alerts.push({type:'large',id:t.id,title:'Compra acima do alerta',detail:label,amount:Number(t.amount),key:'large:'+t.id});
 }
 for(const b of consumptionBudgets(transactions,month,accounts)){
  if(b.planned<=0||b.spent/b.planned<0.8)continue;
  const threshold=b.spent>=b.planned?100:80;
  const label=b.category+(b.account_id?' · '+(accounts.find(a=>a.id===b.account_id)?.name||'Cartão'):'');
  alerts.push({type:'budget',threshold,title:threshold===100?'Orçamento atingido':'Orçamento acima de 80%',detail:label,amount:b.spent,key:'budget:'+month+':'+b.category+':'+(b.account_id||'')+':'+threshold});
 }
 return alerts.sort((a,b)=>(a.days??999)-(b.days??999));
}


export function fundingSource(t){return t?.funding_source==='other'?'other':'salary';}
const plannedMonth=t=>String(t.planned_payment_month||'').slice(0,7);
export function overduePlanRows(transactions,today,accounts=[]){
 return transactions.filter(t=>!t.deleted_at&&t.kind==='expense'&&t.payment_status==='pending'&&!isConsumptionBudget(t)&&(t.recurring_bill_id||isDeferredExpense(t,accounts))&&t.occurred_on<today).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on));
}
export function monthlySummary(transactions,plan,month,accounts=[]){
 const salary=sourceSummary(transactions.filter(t=>fundingSource(t)==='salary'),plan,month,accounts);
 const other=sourceSummary(transactions.filter(t=>fundingSource(t)==='other'),{...plan,monthly_income:plan.other_income||0,protected_reserve:0},month,accounts);
 const totals={};for(const k of Object.keys(salary))totals[k]=Math.round((salary[k]+other[k])*100)/100;
 return {...totals,salary,other};
}
export function futureProjectSummary(projects){
 const open=projects.filter(p=>['pending','approved','in_progress'].includes(p.status));
 const pending=sum(open.filter(p=>p.status==='pending'));
 const approved=sum(open.filter(p=>p.status!=='pending'));
 return {pending,approved,unknown:open.filter(p=>p.amount==null).length,openTotal:Math.round((pending+approved)*100)/100,completed:sum(projects.filter(p=>p.status==='completed'))};
}
export function resourceSummary(items){
 const outstanding=kind=>sum(items.filter(i=>i.kind===kind&&i.amount!=null).map(i=>({amount:Math.max(0,Number(i.amount)-Number(i.settled_amount||0))})));
 const settled=kind=>sum(items.filter(i=>i.kind===kind).map(i=>({amount:i.settled_amount})));
 const receivables=outstanding('receivable'),debts=outstanding('debt');
 return {receivables,debts,received:settled('receivable'),paid:settled('debt'),unknownDebts:items.filter(i=>i.kind==='debt'&&i.amount==null).length,unknownReceivables:items.filter(i=>i.kind==='receivable'&&i.amount==null).length,projectedDifference:Math.round((receivables-debts)*100)/100};
}
