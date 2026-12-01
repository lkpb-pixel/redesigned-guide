import {setupFinance} from './finance-ui.mjs';
import {monthlySummary,emptyPlan,displayBillCategory,isConsumptionBudget,paymentMethod,isExplicitBillPayment,matchBillPayment,incomeProgress,buildAlerts,fundingSource} from './finance-core.mjs';
import { APP_URL, setupRecovery } from './auth-recovery.mjs';
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.0/+esm';
import { normalizeMoney, parseNaturalTransaction, splitInstallments, addMonthsClamped, computeDashboard, budgetStatus, filterTransactions, summarizeBy, monthKey } from './core.mjs';

const SUPABASE_URL='https://xqgrspcmanbeyxbhvavi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_o03cAKcHO77X9-foxIKxAg_o-zeiDxT';
const supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});

const recovery=setupRecovery(supabase.auth,{document,location,history,storage:sessionStorage});
const $=id=>document.getElementById(id);
const state={session:null,user:null,member:null,householdId:null,settings:{monthly_income:0,monthly_budget:0,protected_reserve:0,large_purchase_alert:300},transactions:[],members:[],accounts:[],bills:[],futureProjects:[],resourceItems:[],selectedMonth:monthKey(),loadVersion:0,channels:[],reloadTimer:null,initializing:false,installPrompt:null};
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const localISO=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const setHidden=(id,hidden)=>$(id).classList.toggle('hidden',hidden);
function setLoading(on){setHidden('loading',!on)}
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2600)}
function message(id,text,type='info'){const el=$(id);el.textContent=text;el.className=`inline-message ${type}`;el.classList.remove('hidden')}
function clearMessage(id){const el=$(id);el.textContent='';el.className='inline-message hidden'}
function strongPassword(p){return p.length>=10&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/\d/.test(p)&&/[^A-Za-z0-9]/.test(p)}
function setOnline(){const online=navigator.onLine;$('onlineDot').style.background=online?'#11875d':'#c73b45';$('syncLabel').textContent=online?'Sincronizado':'Sem conexão';$('syncLabel').style.color=online?'':'#c73b45'}
function categorizedTransaction(t){return {...t,category:displayBillCategory(t)}}
function activeTransactions(){return state.transactions.filter(t=>!t.deleted_at&&!isConsumptionBudget(t)).map(categorizedTransaction)}
function trashTransactions(){return state.transactions.filter(t=>!!t.deleted_at).map(categorizedTransaction)}
function currentMonthTransactions(){const mk=state.selectedMonth;return activeTransactions().filter(t=>String(t.occurred_on).slice(0,7)===mk)}
function previousMonthExpense(){const d=new Date(`${state.selectedMonth}-01T12:00:00`);d.setMonth(d.getMonth()-1);const mk=monthKey(d);return activeTransactions().filter(t=>String(t.occurred_on).slice(0,7)===mk&&t.kind==='expense').reduce((s,t)=>s+Number(t.amount||0),0)}

const categoryEmoji={Mercado:'🛒','Combustível':'⛽','Restaurante':'🍽️','Casa':'⌂','Saúde':'✚','Transporte':'↔','Lazer':'✦','Filho':'★','Trabalho':'▣','Renda':'↗','Outros':'•'};
function txRow(t,{trash=false}={}){
  const author=t.created_by===state.user?.id&&!t.recurring_bill_id;
  const date=new Date(`${t.occurred_on}T12:00:00`).toLocaleDateString('pt-BR');
  const installment=t.installment_total?` · ${t.installment_number}/${t.installment_total}`:'';
  const actions=trash?(author?`<button class="mini-btn" data-restore="${t.id}">Restaurar</button>`:''):(author?`<button class="mini-btn" data-edit="${t.id}">Editar</button><button class="mini-btn" data-delete="${t.id}">Excluir</button>`:'');
  return `<div class="tx-row"><div class="tx-icon">${categoryEmoji[t.category]||'•'}</div><div class="tx-main"><div class="tx-title">${escapeHtml(t.description||t.category)}</div><div class="tx-meta">${escapeHtml(t.created_by_name)} · ${escapeHtml(t.category)} · ${fundingSource(t)==='other'?'Outros recebimentos':'Salários'} · ${escapeHtml(t.account)} · ${date}${installment}${t.recurring_bill_id?` · Gasto fixo · ${t.payment_status==='paid'?'Paga':'Pendente'}`:''}</div></div><div class="tx-right"><div class="tx-amount ${t.kind}">${t.kind==='expense'?'-':'+'}${money(t.amount)}</div><div class="tx-actions">${actions}</div></div></div>`;
}
function bindTxActions(container){
  container.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openEdit(b.dataset.edit));
  container.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>deleteTx(b.dataset.delete));
  container.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>restoreTx(b.dataset.restore));
}
function drawList(id,list,trash=false){const el=$(id);if(!list.length){el.innerHTML='<div class="empty-state">Nada para mostrar aqui.</div>';return}el.innerHTML=list.map(t=>txRow(t,{trash})).join('');bindTxActions(el)}
function drawBreakdown(id,entries){const el=$(id);if(!entries.length){el.innerHTML='<div class="empty-state">Sem dados neste mês.</div>';return}const max=entries[0][1]||1;el.innerHTML=entries.map(([label,value])=>`<div class="break-row"><div class="break-top"><span>${escapeHtml(label)}</span><strong>${money(value)}</strong></div><div class="break-bar"><div class="break-fill" style="width:${Math.max(3,value/max*100)}%"></div></div></div>`).join('')}
function drawMembers(){const el=$('membersList');el.innerHTML=state.members.length?state.members.map(m=>`<div class="member-row"><div><strong>${escapeHtml(m.display_name)}</strong><div class="tx-meta">${m.role==='owner'?'Criador da família':'Membro'}</div></div><span class="badge success">ativo</span></div>`).join(''):'<div class="empty-state">Nenhum membro.</div>';setHidden('inviteArea',!(state.member?.role==='owner'&&state.members.length<2))}
function drawCoupleSummary(){const month=currentMonthTransactions();const names=state.members.map(m=>m.display_name);const cards=names.map(name=>{const own=month.filter(t=>t.created_by_name===name&&t.kind==='expense').reduce((s,t)=>s+Number(t.amount||0),0);return `<div class="couple-card"><span>Gastos lançados por ${escapeHtml(name)}</span><strong>${money(own)}</strong></div>`});$('coupleSummary').innerHTML=cards.join('')||'<div class="empty-state">Convide o outro membro para ter a visão conjunta.</div>'}
function drawInsights(dashboard){const current=dashboard.current;const categories=summarizeBy(current,'category');const top=categories[0];const prev=previousMonthExpense();const delta=prev>0?(dashboard.expense-prev)/prev*100:null;const cards=[];
  if(top)cards.push(`<div class="insight-card"><strong>${escapeHtml(top[0])} lidera os gastos</strong><span>${money(top[1])} neste mês.</span></div>`);
  cards.push(`<div class="insight-card"><strong>${dashboard.remainingDays} dias pela frente</strong><span>${money(dashboard.dailySafe)} por dia mantém a reserva protegida.</span></div>`);
  if(delta!==null)cards.push(`<div class="insight-card"><strong>${Math.abs(delta).toFixed(0)}% ${delta>=0?'a mais':'a menos'}</strong><span>em gastos comparado ao mês passado.</span></div>`);
  else cards.push(`<div class="insight-card"><strong>Primeiro mês em construção</strong><span>Quando houver histórico, a comparação aparece aqui.</span></div>`);
  $('insightGrid').innerHTML=cards.join('');
}
function populateCategoryFilter(){const select=$('categoryFilter');const current=select.value;const cats=[...new Set(activeTransactions().map(t=>t.category||'Outros'))].sort((a,b)=>a.localeCompare(b,'pt-BR'));select.innerHTML='<option value="all">Todas categorias</option><option value="__fixed__">Todos os gastos fixos</option>'+cats.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');if([...select.options].some(o=>o.value===current))select.value=current}
function drawTransactions(){const all=[...activeTransactions()].sort((a,b)=>String(b.occurred_on).localeCompare(String(a.occurred_on))||String(b.created_at).localeCompare(String(a.created_at)));drawList('recentList',all.slice(0,6));const filtered=filterTransactions(all,{query:$('searchInput').value,kind:$('kindFilter').value,month:$('monthFilter').value,category:$('categoryFilter').value});drawList('allList',filtered);drawList('trashList',trashTransactions().sort((a,b)=>String(b.deleted_at).localeCompare(String(a.deleted_at))),true)}
function render(){
  const reference=state.selectedMonth===monthKey()?new Date():new Date(`${state.selectedMonth}-01T12:00:00`);
  const d=computeDashboard(activeTransactions(),state.settings,reference);
  const summary=monthlySummary(state.transactions,state.settings,state.selectedMonth,state.accounts);
  d.freeMoney=Math.max(0,summary.salary.balance);d.dailySafe=d.freeMoney/d.remainingDays;
  d.status=budgetStatus(summary.committed,state.settings.monthly_budget,reference);d.budgetRatio=Number(state.settings.monthly_budget)>0?summary.committed/Number(state.settings.monthly_budget):0;
  $('monthLabel').textContent=reference.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}).replace(/^./,c=>c.toUpperCase());
  const income=incomeProgress(Number(state.settings.monthly_income||0)+Number(state.settings.other_income||0),d.income);$('incomeExpected').textContent=money(income.planned);$('incomeRemaining').textContent=money(income.remaining);$('incomeProgressBar').style.width=`${Math.min(100,income.percent??0)}%`;$('incomeProgressText').textContent=income.percent===null?'Sem previsão cadastrada':`${income.percent.toLocaleString('pt-BR')}% da previsão recebida`;$('salaryBalance').textContent=money(summary.salary.balance);$('otherBalance').textContent=money(summary.other.balance);$('incomeTotal').textContent=money(d.income);$('expenseTotal').textContent=money(d.expense);$('freeMoney').textContent=money(d.freeMoney);$('dailySafe').textContent=money(d.dailySafe);$('daysLeft').textContent=`${d.remainingDays} dias restantes`;
  $('statusText').textContent=d.status.label;$('statusHint').textContent=d.status.hint;$('statusBadge').textContent=d.status.label;$('statusBadge').className=`badge ${d.status.tone}`;$('budgetBar').style.width=`${Math.min(100,d.budgetRatio*100)}%`;
  $('budgetUsage').textContent=Number(state.settings.monthly_budget||0)>0?`${Math.round(d.budgetRatio*100)}% do limite usado`:'Sem limite definido';
  const prev=previousMonthExpense();$('monthCompare').textContent=prev>0?`${dashboardDiff(d.expense,prev)}`:'Sem comparação ainda';
  drawInsights(d);populateCategoryFilter();drawTransactions();drawBreakdown('categoryList',summarizeBy(d.current,'category'));drawBreakdown('accountList',summarizeBy(d.current,'account'));drawMembers();drawCoupleSummary();
  $('incomePlanInput').value=formatInput(state.settings.monthly_income);$('otherIncomeInput').value=formatInput(state.settings.other_income);$('budgetInput').value=formatInput(state.settings.monthly_budget);$('reserveInput').value=formatInput(state.settings.protected_reserve);$('alertInput').value=formatInput(state.settings.large_purchase_alert);setOnline();finance.render();renderNotifications();
}
function dashboardDiff(current,prev){const delta=(current-prev)/prev*100;return `${Math.abs(delta).toFixed(0)}% ${delta>=0?'a mais':'a menos'} vs. mês anterior`}
function formatInput(v){return Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}
async function allTransactions(household){
 const rows=[];for(let offset=0;;offset+=1000){const {data,error}=await supabase.from('transactions').select('*').eq('household_id',household).order('id').range(offset,offset+999);if(error)return {error};rows.push(...data);if(data.length<1000)return {data:rows};}
}
async function loadData({quiet=false}={}){
 if(!state.householdId)return;
 const household=state.householdId,month=state.selectedMonth,version=++state.loadVersion;
 if(!quiet)setLoading(true);
 try{
  const generated=await supabase.rpc('generate_bill_month',{p_household_id:household,p_month:month+'-01'});
  if(generated.error)throw generated.error;
  const results=await Promise.all([
   allTransactions(household),
   supabase.from('monthly_plans').select('*').eq('household_id',household).eq('month',month+'-01').maybeSingle(),
   supabase.from('household_members').select('household_id,user_id,display_name,role,created_at').eq('household_id',household).order('created_at'),
   supabase.from('financial_accounts').select('*').eq('household_id',household).order('created_at'),
   supabase.from('recurring_bills').select('*').eq('household_id',household).order('created_at'),
   supabase.from('future_projects').select('*').eq('household_id',household).order('created_at').order('id'),
   supabase.from('resource_items').select('*').eq('household_id',household).order('created_at').order('id')
  ]);
  const failure=results.find(r=>r.error);if(failure)throw failure.error;
  if(version!==state.loadVersion||household!==state.householdId||month!==state.selectedMonth)return;
  [state.transactions,state.settings,state.members,state.accounts,state.bills,state.futureProjects,state.resourceItems]=results.map(r=>r.data);
  state.transactions=state.transactions||[];state.settings=state.settings||emptyPlan();
  render();$('syncLabel').textContent='Sincronizado';return true;
 }catch(error){console.error(error);if(version===state.loadVersion){$('syncLabel').textContent='Falha ao sincronizar';toast('Não foi possível carregar o mês. Verifique a conexão e atualize.');}return false;}
 finally{if(!quiet)setLoading(false);}
}
async function findMembership(){const{data,error}=await supabase.from('household_members').select('household_id,user_id,display_name,role').eq('user_id',state.user.id).maybeSingle();if(error)throw error;return data||null}
function scheduleLoad(){clearTimeout(state.reloadTimer);state.reloadTimer=setTimeout(()=>loadData({quiet:true}),250)}
function subscribeRealtime(){state.channels.forEach(c=>supabase.removeChannel(c));state.channels=[];if(!state.householdId)return;const c=supabase.channel(`finance-${state.householdId}`).on('postgres_changes',{event:'*',schema:'public',table:'transactions',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'UPDATE',schema:'public',table:'household_settings',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'household_members',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'monthly_plans',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'financial_accounts',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'recurring_bills',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'future_projects',filter:`household_id=eq.${state.householdId}`},scheduleLoad).on('postgres_changes',{event:'*',schema:'public',table:'resource_items',filter:`household_id=eq.${state.householdId}`},scheduleLoad).subscribe();state.channels.push(c)}
async function initForSession(session){if(!session||state.initializing||recovery.active)return;state.initializing=true;setLoading(true);try{state.session=session;state.user=session.user;state.member=await findMembership();setHidden('authScreen',true);if(!state.member){setHidden('appScreen',true);setHidden('onboardingScreen',false);return}state.householdId=state.member.household_id;$('currentName').textContent=state.member.display_name;setHidden('onboardingScreen',true);setHidden('appScreen',false);await loadData({quiet:true});subscribeRealtime()}catch(error){console.error(error);toast('Não foi possível iniciar sua sessão.')}finally{state.initializing=false;setLoading(false)}}
async function login(e){e?.preventDefault();clearMessage('authMsg');const email=$('emailInput').value.trim(),password=$('passwordInput').value;if(!email||!password)return message('authMsg','Informe e-mail e senha.','err');$('loginBtn').disabled=true;const{data,error}=await supabase.auth.signInWithPassword({email,password});$('loginBtn').disabled=false;if(error)return message('authMsg','Não foi possível entrar. Confira e-mail, senha e confirmação do cadastro.','err');await initForSession(data.session)}
async function signup(){clearMessage('authMsg');const email=$('emailInput').value.trim(),password=$('passwordInput').value;if(!email||!strongPassword(password))return message('authMsg','Use e-mail válido e senha forte com 10+ caracteres, maiúscula, minúscula, número e símbolo.','err');$('signupBtn').disabled=true;const{data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:APP_URL}});$('signupBtn').disabled=false;if(error)return message('authMsg',error.message,'err');if(data.session)await initForSession(data.session);else message('authMsg','Conta criada. Confirme o e-mail e depois volte para entrar.','ok')}
async function resend(){clearMessage('authMsg');const email=$('emailInput').value.trim();if(!email)return message('authMsg','Informe o e-mail da conta.','err');const{error}=await supabase.auth.resend({type:'signup',email,options:{emailRedirectTo:APP_URL}});if(error)return message('authMsg',error.message,'err');message('authMsg','E-mail de confirmação reenviado.','ok')}
async function setupFamily(action){clearMessage('onboardingMsg');const body={action,displayName:$('displayName').value};if(action==='join')body.inviteCode=$('inviteInput').value.trim().toUpperCase();if(action==='join'&&!body.inviteCode)return message('onboardingMsg','Informe o código recebido.','err');const btn=action==='create'?$('createFamilyBtn'):$('joinFamilyBtn');btn.disabled=true;try{const{data,error}=await supabase.functions.invoke('household-setup',{body});if(error)throw error;if(data?.error)return message('onboardingMsg',data.error,'err');state.member=await findMembership();if(!state.member)throw new Error('membership missing');state.householdId=state.member.household_id;$('currentName').textContent=state.member.display_name;setHidden('onboardingScreen',true);setHidden('appScreen',false);await loadData();subscribeRealtime();if(data?.invite_code){$('inviteCodeBox').textContent=data.invite_code;setHidden('inviteCodeBox',false);toast('Família criada. Copie o código para o outro membro.')}}catch(error){console.error(error);message('onboardingMsg','Não foi possível concluir. Confira a sessão e tente novamente.','err')}finally{btn.disabled=false}}
async function rotateInvite(){const{data,error}=await supabase.functions.invoke('household-setup',{body:{action:'rotate'}});if(error||data?.error)return toast(data?.error||'Não foi possível gerar o código.');$('inviteCodeBox').textContent=data.invite_code;setHidden('inviteCodeBox',false);toast('Novo código gerado.')}

async function settleFromChat(raw,p){
 const date=$('transactionDate').value||localISO();
 if(!navigator.onLine){message('chatMsg','Conecte-se para registrar o pagamento.','err');return true;}
 if(date>localISO()){message('chatMsg','A data de pagamento não pode estar no futuro.','err');return true;}
 const button=$('sendBtn');button.disabled=true;
 try{
  const selected=state.accounts.find(a=>a.id===$('transactionAccount').value);
  if(selected?.kind==='card'||$('transactionMethod').value==='Cartão de crédito'||paymentMethod(raw)==='Cartão de crédito'){
   message('chatMsg','Pagamento de conta no crédito: confira a conta e a compra a prazo na aba Contas para evitar duplicação.','err');return true;
  }
  const generated=await supabase.rpc('generate_bill_month',{p_household_id:state.householdId,p_month:date.slice(0,7)+'-01'});
  if(generated.error)throw generated.error;
  const fresh=await allTransactions(state.householdId);if(fresh.error)throw fresh.error;
  const match=matchBillPayment(raw,p.error?0:p.amount,fresh.data,date);
  if(match.status==='none'){
   if(p.error)return false;
   if(!confirm('Não encontrei uma conta cadastrada correspondente. Registrar como nova despesa?'))return true;
   return false;
  }
  if(match.status==='already_paid'){message('chatMsg','Esta conta já está paga. Nenhuma nova despesa foi criada.','err');return true;}
  if(match.status==='ambiguous'){message('chatMsg','Mais de uma conta corresponde. Selecione a conta e o mês na aba Contas.','err');return true;}
  if(match.status==='amount_mismatch'){message('chatMsg','O valor informado não corresponde ao valor cadastrado. Confira na aba Contas. Nenhuma baixa foi feita.','err');return true;}
  const bill=match.bill;
  const {data,error}=await supabase.from('transactions').update({payment_status:'paid',paid_on:date}).eq('id',bill.id).eq('household_id',state.householdId).eq('payment_status','pending').select('id');
  if(error)throw error;
  if(!data?.length){message('chatMsg','A conta pode já ter sido paga em outro aparelho. Atualize e confira.','err');await loadData({quiet:true});return true;}
  $('chatInput').value='';$('transactionMethod').value='';$('transactionFunding').value='salary';setHidden('parsePreview',true);
  await loadData({quiet:true});setTab('bills');toast('Pagamento registrado: '+bill.description);
  return true;
 }catch(error){console.error(error);message('chatMsg',error.message||'Não foi possível confirmar a baixa.','err');return true;}
 finally{button.disabled=false;}
}

function previewNatural(){const raw=$('chatInput').value;const p=parseNaturalTransaction(raw);const match=matchBillPayment(raw,p.error?0:p.amount,state.transactions,$('transactionDate').value||localISO());if(match.status!=='none'){const labels={match:`Dar baixa em ${match.bill?.description} · ${money(match.bill?.amount)}`,already_paid:'Esta conta já foi paga.',ambiguous:'Mais de uma conta corresponde. Escolha a conta na aba Contas.',amount_mismatch:'Valor diferente da conta cadastrada. Confira na aba Contas.'};$('parsePreview').textContent=labels[match.status];setHidden('parsePreview',false);return;}if(p.error){setHidden('parsePreview',true);return}const text=`${p.kind==='expense'?'Gasto':'Entrada'} de ${money(p.amount)} · ${p.category} · ${p.account}${p.installments>1?` · ${p.installments}x de aproximadamente ${money(p.amount/p.installments)}`:''}`;$('parsePreview').textContent=text;setHidden('parsePreview',false)}
async function addFromChat(){clearMessage('chatMsg');const raw=$('chatInput').value;const p=parseNaturalTransaction(raw);if(isExplicitBillPayment(raw)&&await settleFromChat(raw,p))return;if(p.error)return message('chatMsg','Não encontrei o valor. Ex.: “gastei 85 no mercado”.','err');if(/\b(paguei|pagamento|quitei)\b.*\bfatura\b/i.test(p.description)&&!confirm('Se as compras do cartão já estão registradas, não lance a fatura como nova despesa. Use Contas → Parcelas e compras a pagar. Registrar mesmo assim uma despesa ainda não lançada?'))return;if(!navigator.onLine)return message('chatMsg','Você está offline. Conecte-se para salvar com segurança.','err');const threshold=Number(state.settings.large_purchase_alert||0);if(p.kind==='expense'&&threshold>0&&p.amount>=threshold&&!confirm(`Esse gasto é de ${money(p.amount)}, acima do alerta de ${money(threshold)}. Registrar mesmo assim?`))return;const button=$('sendBtn');button.disabled=true;try{const parts=splitInstallments(p.amount,p.installments);const start=$('transactionDate').value||localISO();const selectedAccount=state.accounts.find(a=>a.id===$('transactionAccount').value);const method=$('transactionMethod').value||paymentMethod(p.description)||(selectedAccount?.kind==='card'?'Cartão de crédito':'');if(method==='Cartão de crédito'&&selectedAccount?.kind!=='card')throw new Error('Selecione o cartão cadastrado para vincular a compra.');if(selectedAccount?.kind==='card'&&method!=='Cartão de crédito')throw new Error('Confira a modalidade e a conta selecionada.');const deferred=p.kind==='expense'&&(p.installments>1||!!method);const group=p.installments>1?crypto.randomUUID():null;const rows=parts.map((amount,i)=>({household_id:state.householdId,created_by:state.user.id,created_by_name:state.member.display_name,kind:p.kind,amount,category:p.category,funding_source:$('transactionFunding').value,account:method==='Cartão de crédito'?selectedAccount.name:method||selectedAccount?.name||p.account,account_id:selectedAccount?.id||null,payment_status:deferred?'pending':'paid',description:p.description,occurred_on:addMonthsClamped(start,i),installment_group:group,installment_number:p.installments>1?i+1:null,installment_total:p.installments>1?p.installments:null,source:'manual'}));const{error}=await supabase.from('transactions').insert(rows);if(error)throw error;$('chatInput').value='';$('transactionMethod').value='';setHidden('parsePreview',true);message('chatMsg',p.installments>1?`Registrado em ${p.installments} parcelas, sem perder centavos.`:`Registrado em ${p.category}.`,'ok');await loadData({quiet:true});setTab('home');toast('Lançamento salvo.')}catch(error){console.error(error);message('chatMsg',error.message||'Não foi possível salvar. Tente novamente.','err')}finally{button.disabled=false}}
async function saveSettings(){
 clearMessage('settingsMsg');const month=state.selectedMonth,household=state.householdId;const button=$('saveSettingsBtn');button.disabled=true;
 try{
  if(!navigator.onLine)throw new Error('Sem conexão');
  const payload={household_id:household,month:month+'-01',monthly_income:normalizeMoney($('incomePlanInput').value),other_income:normalizeMoney($('otherIncomeInput').value),monthly_budget:normalizeMoney($('budgetInput').value),protected_reserve:normalizeMoney($('reserveInput').value),large_purchase_alert:normalizeMoney($('alertInput').value),updated_at:new Date().toISOString()};
  if(Object.values(payload).some(v=>typeof v==='number'&&v<0))throw new Error('Valor negativo');
  const {error}=await supabase.from('monthly_plans').upsert(payload,{onConflict:'household_id,month'});if(error)throw error;
  if(month===state.selectedMonth&&household===state.householdId){state.settings=payload;render();}
  message('settingsMsg',`Planejamento de ${month.split('-').reverse().join('/')} salvo.`,'ok');
 }catch(error){message('settingsMsg','Não foi possível salvar. Confira os valores e a conexão.','err');}finally{button.disabled=false;}
}
function openEdit(id){const t=state.transactions.find(x=>x.id===id);if(!t||t.created_by!==state.user.id)return;$('editId').value=t.id;$('editKind').value=t.kind;$('editAmount').value=formatInput(t.amount);$('editCategory').value=t.category;$('editFunding').value=fundingSource(t);$('editAccount').value=t.account;$('editRegisteredAccount').value=t.account_id||'';$('editDate').value=t.occurred_on;$('editDescription').value=t.description||'';$('editDialog').showModal()}
async function saveEdit(e){e.preventDefault();const id=$('editId').value;const amount=normalizeMoney($('editAmount').value);if(!(amount>0))return toast('Informe um valor maior que zero.');const payload={kind:$('editKind').value,amount,funding_source:$('editFunding').value,category:$('editCategory').value.trim()||'Outros',account:state.accounts.find(a=>a.id===$('editRegisteredAccount').value)?.name||$('editAccount').value.trim()||'Não informado',account_id:$('editRegisteredAccount').value||null,occurred_on:$('editDate').value,description:$('editDescription').value.trim().slice(0,500),updated_at:new Date().toISOString()};const{error}=await supabase.from('transactions').update(payload).eq('id',id).eq('created_by',state.user.id);if(error)return toast('Não foi possível editar.');$('editDialog').close();await loadData({quiet:true});toast('Lançamento atualizado.')}
async function deleteTx(id){if(!confirm('Mover este lançamento para a lixeira?'))return;const{error}=await supabase.from('transactions').update({deleted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('created_by',state.user.id);if(error)return toast('Não foi possível excluir.');await loadData({quiet:true});toast('Movido para a lixeira.')}
async function restoreTx(id){const{error}=await supabase.from('transactions').update({deleted_at:null,updated_at:new Date().toISOString()}).eq('id',id).eq('created_by',state.user.id);if(error)return toast('Não foi possível restaurar.');await loadData({quiet:true});toast('Lançamento restaurado.')}
function download(name,content,type){const blob=new Blob([content],{type}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200)}
function exportJSON(){download('backup_controle_casal.json',JSON.stringify({exported_at:new Date().toISOString(),members:state.members,month:state.selectedMonth,settings:state.settings,accounts:state.accounts,recurring_bills:state.bills,future_projects:state.futureProjects,resource_items:state.resourceItems,transactions:state.transactions.filter(t=>!t.deleted_at),trash:state.transactions.filter(t=>t.deleted_at)},null,2),'application/json')}
function exportCSV(){const rows=[['data','usuario','tipo','categoria','fonte','conta','descricao','valor','status','mes_previsto_quitacao'],...state.transactions.map(t=>[t.occurred_on,t.created_by_name,t.kind,displayBillCategory(t),fundingSource(t),t.account,t.description,Number(t.amount).toFixed(2).replace('.',','),t.deleted_at?'lixeira':isConsumptionBudget(t)?'previsão':t.payment_status==='pending'?'pendente':'ativo',t.planned_payment_month||''])];const csv=rows.map(r=>r.map(x=>`"${String(x??'').replace(/"/g,'""')}"`).join(';')).join('\n');download('lancamentos_controle_casal.csv','\ufeff'+csv,'text/csv;charset=utf-8')}
function setTab(name){document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.id===`tab-${name}`));const titles={home:'Visão do mês',add:'Novo lançamento',transactions:'Histórico',plan:'Planejamento',couple:'Nós dois',bills:'Contas e cartões'};$('pageTitle').textContent=titles[name]||'Controle do Casal';window.scrollTo({top:0,behavior:'smooth'})}
function setupInstall(){window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();state.installPrompt=e;$('installHelp').textContent='Instalação disponível neste dispositivo.'});$('installBtn').onclick=async()=>{if(state.installPrompt){state.installPrompt.prompt();await state.installPrompt.userChoice;state.installPrompt=null}else if(/iphone|ipad|ipod/i.test(navigator.userAgent))alert('No iPhone: abra no Safari → Compartilhar → Adicionar à Tela de Início.');else alert('Abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.')}}
function setupVoice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){$('voiceBtn').style.display='none';return}const rec=new SR();rec.lang='pt-BR';rec.interimResults=false;rec.maxAlternatives=1;$('voiceBtn').onclick=()=>{try{$('voiceBtn').textContent='●';rec.start()}catch{}};rec.onresult=e=>{$('chatInput').value=e.results[0][0].transcript;previewNatural()};rec.onerror=rec.onend=()=>{$('voiceBtn').textContent='🎙'}}
async function logout(){state.channels.forEach(c=>supabase.removeChannel(c));await supabase.auth.signOut();location.reload()}


let notifying=false;
function notificationKey(){return 'cc-alerts:'+state.user?.id+':'+state.householdId;}
function localNotificationPrefs(){
 try{return JSON.parse(localStorage.getItem(notificationKey())||'{}')||{};}catch{return {};}
}
function saveNotificationPrefs(prefs){try{localStorage.setItem(notificationKey(),JSON.stringify(prefs));return true;}catch{return false;}}
function notificationSupported(){return 'Notification'in window&&'serviceWorker'in navigator&&window.isSecureContext;}
function renderNotifications(){
 if(!state.user||!state.householdId)return;
 const alerts=buildAlerts(state.transactions,state.accounts,localISO(),state.selectedMonth===monthKey()?state.settings:{});
 $('notificationList').innerHTML=alerts.map(a=>'<article class="finance-row"><div><strong>'+escapeHtml(a.title)+'</strong><div class="muted">'+escapeHtml(a.detail)+'</div></div><strong>'+money(a.amount)+'</strong></article>').join('')||'<p class="empty-state">Nenhum alerta de hoje.</p>';
 const prefs=localNotificationPrefs();
 $('notificationStatus').textContent=!notificationSupported()?'Notificações do sistema indisponíveis neste navegador.':prefs.enabled&&Notification.permission==='granted'?'Notificações ativadas neste aparelho (com o aplicativo aberto).':Notification.permission==='denied'?'Permissão bloqueada. Altere nas configurações do navegador.':'Notificações desativadas neste aparelho.';
 if(prefs.enabled)void deliverNotifications(alerts);
}
async function deliverNotifications(alerts){
 if(notifying||!notificationSupported()||Notification.permission!=='granted'||!state.user)return;
 const scope=notificationKey();
 const prefs=localNotificationPrefs();
 if(!prefs.enabled)return;
 notifying=true;
 try{
  const reg=await navigator.serviceWorker.getRegistration();
  if(!reg?.active||scope!==notificationKey()||!state.user||!localNotificationPrefs().enabled)return;
  const seen=Object.fromEntries(Object.entries(prefs.seen||{}).filter(([,v])=>Date.now()-v<45*86400000));
  const pending=alerts.filter(a=>!seen[a.key]);
  if(!pending.length)return;
  // One private summary, rather than financial details on the lock screen.
  await reg.showNotification('Controle do Casal',{body:pending.length===1?'Você tem um novo alerta financeiro. Abra o app para conferir.':pending.length+' novos alertas financeiros. Abra o app para conferir.',tag:'controle-casal-alerts',icon:'./icon.svg'});
  if(scope===notificationKey()&&state.user&&localNotificationPrefs().enabled){for(const a of pending)seen[a.key]=Date.now();saveNotificationPrefs({enabled:true,seen});}
 }catch(e){console.warn('Notificação indisponível',e);}
 finally{notifying=false;}
}
$('enableNotifications').onclick=async()=>{
 if(!state.user||!notificationSupported())return toast('Instale o aplicativo ou use um navegador compatível.');
 const scope=notificationKey();
 try{
  const permission=await Notification.requestPermission();
  if(scope!==notificationKey()||!state.user)return;
  if(permission!=='granted'){renderNotifications();return toast('Permissão de notificações não concedida.');}
  if(!saveNotificationPrefs({...localNotificationPrefs(),enabled:true}))return toast('Não foi possível salvar a preferência neste aparelho.');
  renderNotifications();toast('Notificações ativadas neste aparelho.');
 }catch(e){toast('Não foi possível ativar as notificações.');}
};
$('disableNotifications').onclick=()=>{if(state.user){saveNotificationPrefs({...localNotificationPrefs(),enabled:false});renderNotifications();toast('Notificações desativadas.');}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.user)void loadData({quiet:true});});

const finance=setupFinance({supabase,state,$,escapeHtml,money,localISO,loadData,toast});
$('transactionDate').value=localISO();
$('loginForm').addEventListener('submit',login);$('signupBtn').onclick=signup;$('resendBtn').onclick=resend;$('createFamilyBtn').onclick=()=>setupFamily('create');$('joinFamilyBtn').onclick=()=>setupFamily('join');$('logoutOnboarding').onclick=logout;$('logoutBtn').onclick=logout;$('newInviteBtn').onclick=rotateInvite;$('sendBtn').onclick=addFromChat;$('chatInput').addEventListener('input',previewNatural);$('chatInput').addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter')addFromChat()});$('saveSettingsBtn').onclick=saveSettings;$('refreshBtn').onclick=()=>loadData();$('exportBtn').onclick=exportJSON;$('csvBtn').onclick=exportCSV;$('editForm').addEventListener('submit',saveEdit);$('closeEditBtn').onclick=()=>$('editDialog').close();['searchInput','kindFilter','monthFilter','categoryFilter'].forEach(id=>$(id).addEventListener(id==='searchInput'?'input':'change',drawTransactions));document.querySelectorAll('.bottom-nav button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>setTab(b.dataset.go));document.querySelectorAll('.quick-action').forEach(b=>b.onclick=()=>{$('chatInput').value=b.dataset.template;setTab('add');$('chatInput').focus()});window.addEventListener('online',()=>{setOnline();loadData({quiet:true})});window.addEventListener('offline',setOnline);setupInstall();setupVoice();setOnline();$('monthFilter').value=monthKey();

const{data:{session}}=await supabase.auth.getSession();recovery.acceptSession(session);if(session&&!recovery.active)await initForSession(session);supabase.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'){state.channels.forEach(c=>supabase.removeChannel(c));state.channels=[];state.session=null;state.user=null;state.member=null;state.householdId=null;state.transactions=[];state.members=[];state.accounts=[];state.bills=[];state.futureProjects=[];state.resourceItems=[];state.settings=emptyPlan();state.loadVersion++;clearTimeout(state.reloadTimer);setHidden('appScreen',true);setHidden('onboardingScreen',true);setHidden('authScreen',false)}else if(s&&!recovery.active&&s.user?.id!==state.user?.id)initForSession(s)});if('serviceWorker'in navigator&&location.protocol.startsWith('http'))window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));