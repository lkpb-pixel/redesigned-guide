import {normalizeMoney} from './core.mjs';
import {monthlySummary,visibleBills,paymentLabel,validMonth,billCategories,detectBillCategory,displayBillCategory,consumptionBudgets,installmentDebts,isConsumptionBudget,isDeferredExpense,incomeProgress,fundingSource,overduePlanRows,futureProjectSummary,resourceSummary} from './finance-core.mjs';
export function setupFinance({supabase,state,$,escapeHtml:esc,money,localISO,loadData,toast}){
 const memberName=id=>state.members.find(m=>m.user_id===id)?.display_name||'Membro';
 const accountLabel=a=>`${a.name} · ${a.owner_user_id?memberName(a.owner_user_id):'Casal'}`;
 function options(id,html){const select=$(id),value=select.value;select.innerHTML=html;if([...select.options].some(o=>o.value===value))select.value=value;}
 function updateBillCategoryHint(){const name=$('billName').value.trim();$('billCategoryHint').textContent=name?`Categoria: ${$('billCategory').value||detectBillCategory(name)}`:'';}
 $('billCategory').innerHTML='<option value="">Identificar automaticamente</option>'+billCategories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
 $('billName').addEventListener('input',updateBillCategoryHint);
 $('billCategory').addEventListener('change',updateBillCategoryHint);
 function render(){
  const members=state.members.map(m=>`<option value="${esc(m.user_id)}">${esc(m.display_name)}</option>`).join('');
  options('accountOwner','<option value="">Compartilhada — casal</option>'+members);
  options('billResponsible',members);
  const accounts=state.accounts.filter(a=>a.active).map(a=>`<option value="${a.id}">${esc(accountLabel(a))}</option>`).join('');
  options('billAccount','<option value="">Sem conta definida</option>'+accounts);
  options('transactionAccount','<option value="">Detectar pelo texto</option>'+accounts);
  options('editRegisteredAccount','<option value="">Conta informada no texto</option>'+accounts);
  const summary=monthlySummary(state.transactions,state.settings,state.selectedMonth,state.accounts);
  const income=incomeProgress(Number(state.settings.monthly_income||0)+Number(state.settings.other_income||0),summary.income);
  const metrics=[['Receita prevista',income.planned],['Receita recebida',income.received],['Falta receber',income.remaining],['Receita considerada no plano',summary.expectedIncome],['Despesas fixas',summary.fixed],['Parcelas',summary.installments],['Outros gastos',summary.variable],['Reserva restante de consumo',summary.consumptionRemaining],['Dívidas anteriores ainda pendentes',summary.overdue],['Quitação prevista neste mês (atrasadas)',summary.scheduledOverdue],['Atrasadas pagas neste mês',summary.carriedPayments],['Reserva',summary.reserve],['Saldo previsto',summary.balance]];
  const fundingRows=[['Salários',summary.salary,Number(state.settings.monthly_income||0)],['Outros recebimentos',summary.other,Number(state.settings.other_income||0)]];
  $('fundingPlan').innerHTML=fundingRows.map(([label,s,planned])=>`<article class="finance-row"><div><strong>${label}</strong><div class="muted">Previsto ${money(planned)} · Recebido ${money(s.income)} · Falta receber ${money(Math.max(0,planned-s.income))}</div><div class="muted">Compromissos ${money(s.committed)} · Reserva ${money(s.reserve)}</div></div><div><strong>${money(s.balance)}</strong><div class="muted">${s.balance<0?'Déficit previsto':'Saldo previsto'}</div></div></article>`).join('');
  renderOverduePlan();renderFutureProjects();renderResourceItems();
  const budgets=consumptionBudgets(state.transactions,state.selectedMonth,state.accounts);
  $('consumptionList').innerHTML=budgets.map(b=>{
   const title=b.category+(b.account_id?' · '+(state.accounts.find(a=>a.id===b.account_id)?.name||'Cartão'):'');
   return '<article class="finance-row"><div><strong>'+esc(title)+'</strong><div class="muted">Previsto '+money(b.planned)+' · Consumido '+money(b.spent)+'</div><div class="progress"><div class="progress-fill" style="width:'+Math.min(100,b.planned?b.spent/b.planned*100:0)+'%"></div></div></div><div><strong>'+money(b.over||b.remaining)+'</strong><div class="muted">'+(b.over?'Excedido':'Disponível')+'</div></div></article>';
  }).join('')||'<p class="empty-state">Cadastre previsões de mercado, combustível ou cartão na aba Contas.</p>';
  const debts=installmentDebts(state.transactions,state.accounts);
  const debtTotal=debts.reduce((s,t)=>s+Number(t.amount||0),0);
  $('debtList').innerHTML='<p><strong>Saldo devedor: '+money(debtTotal)+'</strong></p>'+debts.map(t=>'<article class="finance-row"><div><strong>'+esc(t.description)+'</strong><div class="muted">'+esc(t.account)+' · '+esc(t.occurred_on.split('-').reverse().join('/'))+(t.installment_total>1?' · '+t.installment_number+'/'+t.installment_total:'')+'</div><span class="badge '+(t.occurred_on<localISO()?'danger':'warning')+'">'+(t.occurred_on<localISO()?'Atrasada':'Pendente')+'</span></div><div><strong>'+money(t.amount)+'</strong>'+(t.created_by===state.user?.id?'<button class="btn soft" data-debt="'+esc(t.id)+'">Marcar paga</button>':'')+'</div></article>').join('');
  const settled=state.transactions.filter(t=>!t.deleted_at&&isDeferredExpense(t,state.accounts)&&t.payment_status==='paid'&&String(t.occurred_on).slice(0,7)===state.selectedMonth);
  if(settled.length)$('debtList').insertAdjacentHTML('beforeend','<details><summary>Pagamentos e parcelas antigas deste mês</summary>'+settled.map(t=>'<article class="finance-row"><div><strong>'+esc(t.description)+'</strong><div class="muted">'+esc(t.account)+' · '+esc(t.occurred_on.split('-').reverse().join('/'))+(t.paid_on?' · Paga em '+esc(t.paid_on.split('-').reverse().join('/')):' · Status antigo, sem data de pagamento')+'</div></div><div><strong>'+money(t.amount)+'</strong>'+(t.created_by===state.user?.id?'<button class="btn soft" data-debt="'+esc(t.id)+'">'+(t.paid_on?'Desfazer pagamento':'Definir pendente')+'</button>':'')+'</div></article>').join('')+'</details>');
  $('debtList').querySelectorAll('[data-debt]').forEach(b=>b.onclick=()=>openPayment(b.dataset.debt));
  $('planSummary').innerHTML=metrics.map(([label,value])=>`<div class="plan-total"><span>${label}</span><strong>${money(value)}</strong></div>`).join('');
  $('overdueNotice').textContent=summary.overdue>0?`${money(summary.overdue)} em contas de meses anteriores ainda não pagas.`:'';
  $('overdueNotice').classList.toggle('hidden',summary.overdue===0);
  $('billMonthLabel').textContent=state.selectedMonth.split('-').reverse().join('/');
  $('billsList').innerHTML=visibleBills(state.transactions,state.selectedMonth).map(t=>{
   const label=paymentLabel(t,localISO());
   return `<article class="finance-row"><div><strong>${esc(t.description)}</strong><div class="muted">Vence ${t.occurred_on.split('-').reverse().join('/')} · ${esc(memberName(t.responsible_user_id))} · ${esc(t.account)} · ${esc(displayBillCategory(t))} · ${fundingSource(t)==='other'?'Outros recebimentos':'Salários'} · Gasto fixo${t.payment_status==='pending'?`<label class="field"><span>Fonte</span><select data-bill-funding="${esc(t.id)}"><option value="salary" ${fundingSource(t)==='salary'?'selected':''}>Salários</option><option value="other" ${fundingSource(t)==='other'?'selected':''}>Outros recebimentos</option></select></label>`:''}</div><span class="badge ${label==='Atrasada'?'danger':label==='Paga'?'success':'warning'}">${label}</span>${t.paid_on?`<small> em ${t.paid_on.split('-').reverse().join('/')}</small>`:''}</div><div><strong>${money(t.amount)}</strong><button class="btn soft" data-pay="${t.id}">${t.payment_status==='paid'?'Desfazer pagamento':'Marcar paga'}</button></div></article>`;
  }).join('')||'<p class="empty-state">Nenhuma conta fixa neste mês.</p>';
  $('billsList').querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>openPayment(b.dataset.pay));
  $('billsList').querySelectorAll('[data-bill-funding]').forEach(select=>select.onchange=async()=>{
   if(!navigator.onLine){toast('Conecte-se à internet.');render();return;}
   select.disabled=true;try{
    const {data,error}=await supabase.from('transactions').update({funding_source:select.value}).eq('id',select.dataset.billFunding).eq('household_id',state.householdId).eq('payment_status','pending').select('id');
    if(error||!data?.length)throw error||new Error('Conta não está mais pendente.');
    await loadData({quiet:true});toast('Fonte de pagamento atualizada.');
   }catch(e){toast(e.message||'Não foi possível salvar.');render();}finally{select.disabled=false;}
  });
  $('billTemplates').innerHTML=state.bills.map(b=>`<article class="finance-row"><div><strong>${esc(b.name)}</strong><div class="muted">${money(b.amount)} · ${esc(displayBillCategory({recurring_bill_id:b.id,description:b.name,category:b.category}))} · ${fundingSource(b)==='other'?'Outros recebimentos':'Salários'} · ${({0:'Uma vez',1:'Mensal',3:'Trimestral',12:'Anual'})[b.interval_months]} · ${b.active?'Ativa':'Pausada'}</div></div><div class="button-row"><button class="mini-btn" data-edit-bill="${b.id}">Editar</button><button class="mini-btn" data-toggle-bill="${b.id}">${b.active?'Pausar':'Ativar'}</button></div></article>`).join('')||'<p class="empty-state">Cadastre a primeira conta fixa.</p>';
  $('billTemplates').querySelectorAll('[data-edit-bill]').forEach(b=>b.onclick=()=>editBill(b.dataset.editBill));
  $('billTemplates').querySelectorAll('[data-toggle-bill]').forEach(b=>b.onclick=()=>toggle('recurring_bills',state.bills,b.dataset.toggleBill,b));
  $('registeredAccounts').innerHTML=state.accounts.map(a=>`<article class="finance-row"><div><strong>${esc(a.name)}</strong><div class="muted">${({bank:'Banco',card:'Cartão',cash:'Dinheiro'})[a.kind]} · ${esc(a.owner_user_id?memberName(a.owner_user_id):'Compartilhada')} · ${a.active?'Ativa':'Arquivada'}</div></div><div class="button-row"><button class="mini-btn" data-edit-account="${a.id}">Editar</button><button class="mini-btn" data-toggle-account="${a.id}">${a.active?'Arquivar':'Ativar'}</button></div></article>`).join('')||'<p class="empty-state">Cadastre um banco, cartão ou carteira.</p>';
  $('registeredAccounts').querySelectorAll('[data-edit-account]').forEach(b=>b.onclick=()=>editAccount(b.dataset.editAccount));
  $('registeredAccounts').querySelectorAll('[data-toggle-account]').forEach(b=>b.onclick=()=>toggle('financial_accounts',state.accounts,b.dataset.toggleAccount,b));
 }
 async function save(table,id,payload){
  if(!navigator.onLine)throw new Error('Conecte-se à internet para salvar.');
  const query=id?supabase.from(table).update(payload).eq('id',id).eq('household_id',state.householdId):supabase.from(table).insert({...payload,household_id:state.householdId});
  const {data,error}=await query.select('id');if(error)throw error;if(!data?.length)throw new Error('Nada foi salvo. Atualize e tente novamente.');
 }
 async function toggle(table,rows,id,button){const row=rows.find(x=>x.id===id);if(!row)return;button.disabled=true;try{await save(table,id,{active:!row.active});await loadData({quiet:true});}catch(e){toast(e.message);}finally{button.disabled=false;}}
 function editAccount(id){const a=state.accounts.find(a=>a.id===id);$('accountId').value=a.id;$('accountName').value=a.name;$('accountKind').value=a.kind;$('accountOwner').value=a.owner_user_id||'';$('accountForm').closest('details').open=true;$('accountForm').scrollIntoView({behavior:'smooth'});$('accountName').focus();}
 function editBill(id){const b=state.bills.find(b=>b.id===id);$('billId').value=b.id;$('billName').value=b.name;$('billCategory').value=b.category==='Casa'?'':b.category||'';$('billFunding').value=fundingSource(b);updateBillCategoryHint();$('billAmount').value=Number(b.amount).toFixed(2).replace('.',',');$('billStart').value=b.starts_on;$('billEnd').value=b.ends_on||'';$('billInterval').value=b.interval_months;$('billResponsible').value=b.responsible_user_id;$('billAccount').value=b.account_id||'';$('billForm').closest('details').open=true;$('billForm').scrollIntoView({behavior:'smooth'});$('billName').focus();}


 const futureStatusLabels={pending:'Aguardando aprovação',approved:'Aprovado — a executar',in_progress:'Em andamento',completed:'Concluído',cancelled:'Cancelado'};

 function renderResourceItems(){
  const items=state.resourceItems||[],s=resourceSummary(items);
  $('resourceSummary').innerHTML=[['Recebimentos pendentes',s.receivables],['Dívidas a quitar',s.debts],['Diferença projetada (valores conhecidos)',s.projectedDifference],['Recebido acumulado',s.received],['Pago acumulado',s.paid]].map(([label,value])=>'<div class="plan-total"><span>'+esc(label)+'</span><strong>'+money(value)+'</strong></div>').join('')+'<p class="muted">'+s.unknownDebts+' dívida(s) e '+s.unknownReceivables+' recebimento(s) sem valor confirmado. Não é saldo em caixa.</p>';
  for(const [kind,id] of [['receivable','receivablesList'],['debt','conditionalDebtsList']]){
   $(id).innerHTML=items.filter(i=>i.kind===kind).map(i=>{
    const balance=i.amount==null?null:Math.max(0,Number(i.amount)-Number(i.settled_amount||0));
    return '<article class="finance-row"><div><strong>'+esc(i.name)+'</strong><div class="muted">'+esc(i.target_month?i.target_month.slice(0,7).split('-').reverse().join('/'):'Mês a definir')+' · '+(balance===0?'Quitado / recebido':balance===null?'Valor a confirmar':'Pendente')+'</div><div class="muted">'+(i.amount==null?'Total a confirmar':'Total '+money(i.amount))+' · '+(kind==='debt'?'Pago ':'Recebido ')+money(i.settled_amount||0)+'</div>'+(i.note?'<p class="muted">'+esc(i.note)+'</p>':'')+'</div><div><strong>'+(balance==null?'A confirmar':money(balance))+'</strong><button class="btn soft" data-resource-edit="'+esc(i.id)+'">Editar</button></div></article>';
   }).join('')||'<p class="empty-state">Nenhum registro.</p>';
   $(id).querySelectorAll('[data-resource-edit]').forEach(b=>b.onclick=()=>editResource(b.dataset.resourceEdit));
  }
 }
 function editResource(id){
  const i=state.resourceItems.find(i=>i.id===id);if(!i)return;
  $('resourceId').value=i.id;$('resourceKind').value=i.kind;$('resourceName').value=i.name;$('resourceAmount').value=i.amount==null?'':Number(i.amount).toFixed(2).replace('.',',');$('resourceSettled').value=Number(i.settled_amount||0).toFixed(2).replace('.',',');$('resourceMonth').value=String(i.target_month||'').slice(0,7);$('resourceNote').value=i.note||'';$('resourceDetails').open=true;$('resourceForm').scrollIntoView({behavior:'smooth'});
 }
 function clearResourceForm(){$('resourceForm').reset();$('resourceId').value='';$('resourceMsg').textContent='';}
 $('resourceCancel').onclick=clearResourceForm;
 $('resourceForm').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('resourceSave');button.disabled=true;
  try{
   const name=$('resourceName').value.trim(),raw=$('resourceAmount').value.trim(),paid=$('resourceSettled').value.trim(),amount=raw?normalizeMoney(raw):null,settled=paid?normalizeMoney(paid):0,month=$('resourceMonth').value;
   if(!name||(raw&&(!(amount>0)||!/^[\d.,\sR$]+$/i.test(raw)))||(paid&&(!/^[\d.,\sR$]+$/i.test(paid)||settled<0))||(amount==null&&settled>0)||(amount!=null&&settled>amount))throw new Error('Confira o nome, valor total e valor acumulado.');
   if(month&&!validMonth(month))throw new Error('Confira o mês.');
   await save('resource_items',$('resourceId').value,{kind:$('resourceKind').value,name,amount,settled_amount:settled,target_month:month?month+'-01':null,note:$('resourceNote').value.trim(),updated_at:new Date().toISOString()});
   clearResourceForm();await loadData({quiet:true});toast('Registro salvo.');
  }catch(e){$('resourceMsg').textContent=e.message||'Não foi possível salvar.';}finally{button.disabled=false;}
 });

 function renderFutureProjects(){
  const projects=state.futureProjects||[],tot=futureProjectSummary(projects);
  $('futureSummary').innerHTML=[['Aguardando aprovação',tot.pending],['Aprovados / em andamento',tot.approved],['Total previsto em aberto',tot.openTotal],['Concluídos (estimativa)',tot.completed]].map(([label,value])=>'<div class="plan-total"><span>'+label+'</span><strong>'+money(value)+'</strong></div>').join('')+'<p class="muted">'+tot.unknown+' previsão(ões) em aberto sem valor definido.</p>';
  $('futureList').innerHTML=projects.map(p=>'<article class="finance-row"><div><strong>'+esc(p.name)+'</strong><div class="muted">'+esc(p.category||'Sem categoria')+' · '+esc(p.funding_source==='other'?'Outros recebimentos':p.funding_source==='salary'?'Salários':'Fonte a definir')+' · '+esc(p.target_month?p.target_month.slice(0,7).split('-').reverse().join('/'):'Mês a definir')+'</div><span class="badge '+(p.status==='completed'?'success':p.status==='cancelled'?'neutral':'warning')+'">'+esc(futureStatusLabels[p.status])+'</span>'+(p.next_action?'<p class="muted">'+esc(p.next_action)+'</p>':'')+'</div><div><strong>'+(p.amount==null?'A verificar':money(p.amount))+'</strong><button class="btn soft" data-future-edit="'+esc(p.id)+'">Editar</button></div></article>').join('')||'<p class="empty-state">Nenhuma previsão cadastrada.</p>';
  $('futureList').querySelectorAll('[data-future-edit]').forEach(b=>b.onclick=()=>editFutureProject(b.dataset.futureEdit));
 }
 function editFutureProject(id){
  const p=state.futureProjects.find(p=>p.id===id);if(!p)return;
  $('futureId').value=p.id;$('futureName').value=p.name;$('futureAmount').value=p.amount==null?'':Number(p.amount).toFixed(2).replace('.',',');$('futureCategory').value=p.category||'';$('futureFunding').value=p.funding_source;$('futureMonth').value=String(p.target_month||'').slice(0,7);$('futureStatus').value=p.status;$('futureAction').value=p.next_action||'';
  $('futureDetails').open=true;$('futureForm').scrollIntoView({behavior:'smooth'});$('futureName').focus();
 }
 function clearFutureForm(){$('futureForm').reset();$('futureId').value='';$('futureMsg').textContent='';}
 $('futureCancel').onclick=clearFutureForm;
 $('futureForm').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('futureSave');button.disabled=true;
  try{
   const text=$('futureAmount').value.trim();const amount=text?normalizeMoney(text):null;
   if(text&&(!(amount>0)||!/^[\d.,\sR$]+$/i.test(text)))throw new Error('Informe um valor positivo ou deixe em branco.');
   const month=$('futureMonth').value;if(month&&!validMonth(month))throw new Error('Confira o mês pretendido.');
   const name=$('futureName').value.trim();if(!name)throw new Error('Informe a descrição.');
   await save('future_projects',$('futureId').value,{name,amount,category:$('futureCategory').value.trim(),funding_source:$('futureFunding').value,target_month:month?month+'-01':null,status:$('futureStatus').value,next_action:$('futureAction').value.trim(),updated_at:new Date().toISOString()});
   clearFutureForm();await loadData({quiet:true});toast('Previsão salva.');
  }catch(e){$('futureMsg').textContent=e.message||'Não foi possível salvar.';}finally{button.disabled=false;}
 });

 function renderOverduePlan(){
  const rows=overduePlanRows(state.transactions,localISO(),state.accounts);
  $('overduePlanList').innerHTML='<p><strong>Total em atraso: '+money(rows.reduce((s,t)=>s+Number(t.amount||0),0))+'</strong></p>'+rows.map(t=>{
   const allowed=t.recurring_bill_id||t.created_by===state.user?.id;
   return '<article class="finance-row" data-overdue="'+esc(t.id)+'"><div><strong>'+esc(t.description||t.category)+'</strong><div class="muted">Vencimento original: '+esc(t.occurred_on.split('-').reverse().join('/'))+' · '+money(t.amount)+'</div><label class="field"><span>Fonte de pagamento</span><select data-funding '+(allowed?'':'disabled')+'><option value="salary" '+(fundingSource(t)==='salary'?'selected':'')+'>Salários</option><option value="other" '+(fundingSource(t)==='other'?'selected':'')+'>Outros recebimentos</option></select></label><label class="field"><span>Mês previsto de quitação (opcional)</span><input type="month" data-month min="'+esc(localISO().slice(0,7))+'" value="'+esc(String(t.planned_payment_month||'').slice(0,7))+'" '+(allowed?'':'disabled')+'></label></div><div><span class="badge danger">Atrasada</span>'+(allowed?'<button class="btn soft" data-save-plan>Salvar plano</button><button class="btn soft" data-pay-plan>Marcar paga</button>':'')+'</div></article>';
  }).join('');
  if(!rows.length)$('overduePlanList').insertAdjacentHTML('beforeend','<p class="empty-state">Nenhuma conta atrasada.</p>');
  $('overduePlanList').querySelectorAll('[data-save-plan]').forEach(button=>button.onclick=async()=>{
   const row=button.closest('[data-overdue]'),month=row.querySelector('[data-month]').value,source=row.querySelector('[data-funding]').value;
   if(month&&(!validMonth(month)||month<localISO().slice(0,7)))return toast('Escolha o mês atual ou um mês futuro.');
   if(!navigator.onLine)return toast('Conecte-se à internet para salvar.');
   button.disabled=true;try{
    const {data,error}=await supabase.from('transactions').update({funding_source:source,planned_payment_month:month?month+'-01':null}).eq('id',row.dataset.overdue).eq('household_id',state.householdId).eq('payment_status','pending').select('id');
    if(error||!data?.length)throw error||new Error('Conta não está mais pendente.');
    await loadData({quiet:true});toast('Plano de quitação salvo.');
   }catch(e){toast(e.message||'Não foi possível salvar.');}finally{button.disabled=false;}
  });
  $('overduePlanList').querySelectorAll('[data-pay-plan]').forEach(b=>b.onclick=()=>openPayment(b.closest('[data-overdue]').dataset.overdue));
 }
 function openPayment(id){const t=state.transactions.find(t=>t.id===id);if(!t||isConsumptionBudget(t))return;$('paymentMsg').textContent='';$('paymentId').value=id;$('paymentTitle').textContent=t.description;$('paymentDate').value=t.paid_on||localISO();$('paymentDate').max=localISO();$('paymentDate').disabled=t.payment_status==='paid';$('paymentSave').textContent=t.payment_status==='paid'?'Confirmar: voltar a pendente':'Confirmar pagamento';$('paymentDialog').showModal();}
 $('paymentForm').addEventListener('submit',async e=>{e.preventDefault();const t=state.transactions.find(t=>t.id===$('paymentId').value);if(!t)return;const button=$('paymentSave');button.disabled=true;try{
  if(!navigator.onLine)throw new Error('Conecte-se à internet para salvar.');
  const paid=t.payment_status!=='paid';const date=$('paymentDate').value;if(paid&&(!date||date>localISO()))throw new Error('Escolha uma data de pagamento até hoje.');
  const {data,error}=await supabase.from('transactions').update({payment_status:paid?'paid':'pending',paid_on:paid?date:null}).eq('id',t.id).eq('household_id',state.householdId).select('id');
  if(error)throw error;if(!data?.length)throw new Error('Pagamento não salvo. Atualize e tente novamente.');$('paymentDialog').close();await loadData({quiet:true});toast(paid?'Pagamento registrado.':'Conta voltou a pendente.');
 }catch(error){$('paymentMsg').textContent=error.message;}finally{button.disabled=false;}});
 $('closePayment').onclick=()=>$('paymentDialog').close();
 $('accountForm').addEventListener('submit',async e=>{e.preventDefault();const button=$('saveAccount');button.disabled=true;try{await save('financial_accounts',$('accountId').value,{name:$('accountName').value.trim(),kind:$('accountKind').value,owner_user_id:$('accountOwner').value||null});$('accountForm').reset();$('accountId').value='';await loadData({quiet:true});toast('Conta salva.');}catch(error){$('accountMsg').textContent=error.message;}finally{button.disabled=false;}});
 $('billForm').addEventListener('submit',async e=>{e.preventDefault();const button=$('saveBill');button.disabled=true;try{
  const amount=normalizeMoney($('billAmount').value);if(!(amount>0))throw new Error('Informe um valor maior que zero.');
  const start=$('billStart').value,end=$('billEnd').value;if(!start||(end&&end<start))throw new Error('Confira as datas de início e fim.');
  const category=$('billCategory').value||detectBillCategory($('billName').value);if(category==='Cartão de crédito'&&$('billAccount').value&&!state.accounts.some(a=>a.id===$('billAccount').value&&a.kind==='card'))throw new Error('Selecione um cartão ou deixe sem conta definida para prever todos os cartões.');
  await save('recurring_bills',$('billId').value,{name:$('billName').value.trim(),category,funding_source:$('billFunding').value,amount,starts_on:start,ends_on:end||null,interval_months:Number($('billInterval').value),responsible_user_id:$('billResponsible').value,account_id:$('billAccount').value||null});
  $('billForm').reset();$('billId').value='';updateBillCategoryHint();$('billStart').value=localISO();await loadData({quiet:true});toast('Conta fixa salva.');
 }catch(error){$('billMsg').textContent=error.message;}finally{button.disabled=false;}});
 for(const id of ['account','bill'])$(id+'Cancel').onclick=()=>{$(id+'Form').reset();$(id+'Id').value='';if(id==='bill')updateBillCategoryHint();};
 $('selectedMonth').value=state.selectedMonth;
 $('selectedMonth').addEventListener('change',async()=>{const m=$('selectedMonth').value;if(!validMonth(m)){$('selectedMonth').value=state.selectedMonth;return;}const previous=state.selectedMonth;$('settingsMsg').textContent='';$('settingsMsg').classList.add('hidden');state.selectedMonth=m;$('monthFilter').value=m;const ok=await loadData();if(ok===false&&state.selectedMonth===m){state.selectedMonth=previous;$('selectedMonth').value=previous;$('monthFilter').value=previous;}});
 $('billStart').value=localISO();
 return {render,accountLabel};
}
