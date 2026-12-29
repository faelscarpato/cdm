'use strict';
/* CDM-MB Qualidade — versão da qualidade na mesma base do Líder de Produção (CDM-MB v4)
   Modos: Supabase (login + RLS) ou demonstração local (localStorage). */
const TABLES = ['turnos','maquinas','pecas','moldes','maquina_molde','operadores','vistorias_qualidade','relatorios_ia'];
const DEMO_KEY = 'cdm_mb_qualidade_demo_v1';
const CONN_KEY = 'cdm_mb_v2_connection';
const GEMINI_KEY = 'cdm_mb_v2_gemini_key';
const GEMINI_MODEL_KEY = 'cdm_mb_v2_gemini_model';
const GEMINI_PROXY_KEY = 'cdm_mb_v2_gemini_proxy_url';
const state = {
  mode: 'demo', supabase: null, user: null, page: 'hoje', configTab: 'operadores',
  date: new Date().toLocaleDateString('en-CA'), turnoId: null,
  dashStart: null, dashEnd: null, charts: [], data: {}, loadedRange: null
};
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
const num = v => { if (v === '' || v === null || v === undefined) return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (v, d=2) => v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtInt = v => v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR');
const dateBR = iso => iso ? iso.split('-').reverse().join('/') : '—';
const timeShort = t => t ? String(t).slice(0,5) : '—';
let _toastTimer=null;
function toast(msg, error=false){ const el=$('#toast'); el.textContent=msg; el.className='toast show'+(error?' error':''); clearTimeout(_toastTimer); _toastTimer=setTimeout(()=>el.classList.remove('show'),3600); }
function toastAction(msg, label, fn){
  const el=$('#toast'); el.textContent=msg; el.className='toast show';
  const b=document.createElement('button'); b.className='toast-action'; b.textContent=label;
  b.addEventListener('click',()=>{ el.classList.remove('show'); fn(); });
  el.appendChild(b);
  clearTimeout(_toastTimer); _toastTimer=setTimeout(()=>el.classList.remove('show'),7000);
}
function byId(table,id){ return (state.data[table]||[]).find(x=>x.id===id) || null; }
function active(table){ return (state.data[table]||[]).filter(x=>x.ativo !== false); }
function sortBy(arr, fn){ return [...arr].sort((a,b)=>String(fn(a)??'').localeCompare(String(fn(b)??''),'pt-BR',{numeric:true})); }

function normalizeSupabaseUrl(url){
  let u=String(url||'').trim().replace(/\/$/,'');
  u=u.replace(/\/(rest|auth|storage|realtime)\/v1$/,'');
  return u;
}
function connectionConfig(){
  try { const saved=JSON.parse(localStorage.getItem(CONN_KEY)||'null');
    if(saved?.supabaseUrl && saved?.supabaseAnonKey) return {supabaseUrl:normalizeSupabaseUrl(saved.supabaseUrl),supabaseAnonKey:String(saved.supabaseAnonKey).trim()}; } catch(e){}
  const c=window.CDM_CONFIG||{};
  return c.supabaseUrl && c.supabaseAnonKey ? {supabaseUrl:normalizeSupabaseUrl(c.supabaseUrl),supabaseAnonKey:String(c.supabaseAnonKey).trim()} : null;
}
function keyRole(key){
  if(String(key).startsWith('sb_secret_')) return 'secret';
  if(String(key).startsWith('sb_publishable_')) return 'publishable';
  try{ const payload=JSON.parse(atob(String(key).split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))); return payload.role||'jwt'; }catch(e){ return 'desconhecida'; }
}
async function testSupabaseConnection(url,key){
  const base=normalizeSupabaseUrl(url); const role=keyRole(key);
  if(!/^https:\/\/[^.]+\.supabase\.co$/.test(base)) throw new Error('URL fora do padrão https://SEU-PROJETO.supabase.co');
  if(role==='service_role'||role==='secret') throw new Error('Essa é a chave secreta/service_role. Use a chave anon/publishable.');
  const resp=await fetch(base+'/auth/v1/health',{headers:{apikey:key}});
  if(!resp.ok) throw new Error('Auth respondeu HTTP '+resp.status+'. Confira URL e chave anon do mesmo projeto.');
  return {base,role};
}
function loadDemo(){
  try { const saved=JSON.parse(localStorage.getItem(DEMO_KEY)||'null');
    if(saved){
      if(!Array.isArray(saved.vistorias_qualidade)) saved.vistorias_qualidade=[];
      return saved;
    } } catch(e){}
  return structuredClone(window.CDM_SEED);
}
function saveDemo(){ if(state.mode==='demo') localStorage.setItem(DEMO_KEY, JSON.stringify(state.data)); }

let _initDone=false;
async function init(){
  if(_initDone) return; _initDone=true;
  if('serviceWorker' in navigator && location.protocol.startsWith('http')){
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  }
  window.addEventListener('offline',()=>toast('Sem internet: dá para olhar as telas, mas lançar precisa de conexão.',true));
  window.addEventListener('online',()=>toast('Internet voltou.'));
  $('#global-date').value = state.date;
  bindShell();
  const cfg = connectionConfig();
  if(cfg && window.supabase){
    state.mode='supabase';
    state.supabase = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    try{
      // Sem travar na tela branca se o projeto estiver pausado/lento:
      // 6s sem resposta da sessão cai para a tela de login.
      const {data} = await Promise.race([
        state.supabase.auth.getSession(),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('sessao-lenta')),6000))
      ]);
      state.user = data.session?.user || null;
    }catch(e){ state.user=null; }
    state.supabase.auth.onAuthStateChange((_e,session)=>{ state.user=session?.user||null; });
    if(!state.user){ showLogin(cfg); return; }
  } else if(cfg && !window.supabase){
    // Há conexão configurada, mas a biblioteca não carregou (internet).
    // Não abrir em demonstração como se nada fosse: o inspetor escolheria
    // lançar no local achando que está no banco real.
    state.mode='demo'; state.data=loadDemo();
    showLogin(cfg);
    $('#login-error').textContent='Não consegui carregar a conexão com o banco (verifique a internet e recarregue a página). Para usar sem banco, toque em "Entrar em demonstração local" — nesse modo os dados ficam só neste aparelho.';
    return;
  } else {
    state.mode='demo'; state.data=loadDemo();
  }
  await enterApp();
}
function showLogin(cfg=connectionConfig()){
  $('#login-screen').classList.remove('hidden'); $('#app').classList.add('hidden');
  const host=cfg?new URL(cfg.supabaseUrl).host:'';
  $('#login-project').textContent=host?('Projeto conectado: '+host+' · chave: '+keyRole(cfg.supabaseAnonKey)):'';
}
async function enterApp(){
  $('#login-screen').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#demo-banner').classList.toggle('hidden', state.mode!=='demo');
  await reloadData();
}
function neededRange(){
  const d=new Date(state.date+'T12:00:00'); d.setDate(d.getDate()-1);
  return [d.toLocaleDateString('en-CA'), state.date];
}
async function ensureRangeLoaded(){
  // Só volta ao banco se a data/período saiu da faixa já carregada.
  if(state.mode!=='supabase'||!state.loadedRange) return renderPage();
  const [ini,fim]=neededRange();
  if(ini<state.loadedRange[0]||fim>state.loadedRange[1]) return reloadData();
  renderPage();
}
async function reloadData(){
  try{
    if(state.mode==='supabase'){
      // Cadastros são pequenos: vêm inteiros. Registros do dia vêm só do
      // período em uso (data selecionada + período do Dashboard), ordenados.
      // Relatórios vêm sem o snapshot pesado, últimos 50.
      const [ini,fim]=neededRange();
      const CADASTROS=['turnos','maquinas','pecas','moldes','maquina_molde','operadores'];
      const queries=[
        ...CADASTROS.map(t=>[t,state.supabase.from(t).select('*').limit(5000)]),
        ['vistorias_qualidade',state.supabase.from('vistorias_qualidade').select('*').gte('data',ini).lte('data',fim).order('criado_em',{ascending:true}).limit(5000)],
        ['relatorios_ia',state.supabase.from('relatorios_ia').select('id,tipo,titulo,periodo_inicio,periodo_fim,maquina_id,conteudo_md,modelo,criado_em').order('criado_em',{ascending:false}).limit(50)],
      ];
      const results=await Promise.all(queries.map(q=>q[1]));
      results.forEach((r,i)=>{ if(r.error) throw new Error(queries[i][0]+': '+r.error.message); state.data[queries[i][0]]=r.data||[]; });
      state.loadedRange=[ini,fim];
    } else {
      state.data = loadDemo();
    }
    if(!state.turnoId || !byId('turnos',state.turnoId)) state.turnoId = active('turnos')[0]?.id || null;
    renderTurnoSelect(); renderPage();
  }catch(err){ console.error(err); toast('Erro ao carregar dados: '+err.message,true); }
}
function renderTurnoSelect(){
  const sel=$('#global-turno');
  sel.innerHTML = active('turnos').map(t=>`<option value="${esc(t.id)}" ${t.id===state.turnoId?'selected':''}>${esc(t.nome)}</option>`).join('') || '<option value="">Sem turno</option>';
}
function bindShell(){
  $$('#main-nav button').forEach(b=>b.addEventListener('click',()=>{ state.page=b.dataset.page; renderPage(); window.scrollTo(0,0); }));
  $('#global-date').addEventListener('change',e=>{ state.date=e.target.value; ensureRangeLoaded(); });
  $('#global-turno').addEventListener('change',e=>{ state.turnoId=e.target.value; renderPage(); });
  $('#refresh-btn').addEventListener('click',()=>reloadData());
  $('#login-form').addEventListener('submit',async e=>{
    e.preventDefault();
    if(!state.supabase) return toast('Conexão com o banco não carregou. Verifique a internet e recarregue a página.',true);
    const {data,error}=await state.supabase.auth.signInWithPassword({email:$('#login-email').value.trim().toLowerCase(),password:$('#login-password').value});
    if(error){
      const msg=/invalid login credentials/i.test(error.message)
        ? 'Credencial inválida. Confira: 1) e-mail/senha exatos; 2) usuário criado neste mesmo projeto Supabase da URL; 3) em Authentication > Users, e-mail confirmado (Auto Confirm); 4) provedor Email ativado.'
        : /email not confirmed/i.test(error.message)
        ? 'E-mail ainda não confirmado. No Supabase: Authentication > Users > usuário > confirmar e-mail, ou recrie marcando Auto Confirm User.'
        : error.message;
      $('#login-error').textContent=msg; return toast(msg,true);
    }
    state.user=data.user; await enterApp();
  });
  $('#login-show-password').addEventListener('change',e=>{ $('#login-password').type=e.target.checked?'text':'password'; });
  $('#login-demo').addEventListener('click',async()=>{ state.mode='demo'; state.data=loadDemo(); await enterApp(); });
  $('#login-config').addEventListener('click',()=>openConnectionModal(true));
  $('#login-test').addEventListener('click',async()=>{
    const cfg=connectionConfig(); if(!cfg)return toast('Sem conexão configurada.',true);
    try{ const r=await testSupabaseConnection(cfg.supabaseUrl,cfg.supabaseAnonKey);
      $('#login-error').textContent='Conexão OK com '+r.base+' (chave '+r.role+'). Se o login falhar, o problema está no usuário/senha/confirmação de e-mail.';
    }catch(err){ $('#login-error').textContent=err.message; }
  });
  $('#login-reset').addEventListener('click',async()=>{
    if(!state.supabase) return toast('Conexão com o banco não carregou. Verifique a internet e recarregue a página.',true);
    const email=$('#login-email').value.trim().toLowerCase();
    if(!email)return toast('Preencha o e-mail para redefinir a senha.',true);
    const {error}=await state.supabase.auth.resetPasswordForEmail(email);
    $('#login-error').textContent=error?error.message:'Se o e-mail existir neste projeto, o Supabase enviou o link de redefinição.';
  });
  $('#modal-close').addEventListener('click',closeModal);
  $('#modal').addEventListener('click',e=>{ if(e.target.id==='modal') closeModal(); });
}
const PAGE_META={
  hoje:['Hoje','Resumo e pendências da ronda'], vistoria:['Vistoria','Registrar a ronda do turno'],
  moldes:['Moldes','Padrões por molde'],
  alertas:['Alertas','Diferenças entre vistorias do mesmo molde'], relatorios:['Relatórios','Folha do dia e análises salvas'],
  configuracoes:['Configurações','Cadastros editáveis, conexão e IA']
};
function renderPage(){
  $$('#main-nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===state.page));
  const TITULOS={hoje:'Hoje',vistoria:'Vistoria',moldes:'Moldes',alertas:'Alertas',relatorios:'Relatórios',configuracoes:'Config'};
  $('#page-title').textContent=TITULOS[state.page]||PAGE_META[state.page][0];
  $('#page-subtitle').textContent=PAGE_META[state.page][1]+' · '+dateBR(state.date);
  state.charts.forEach(c=>{try{c.destroy()}catch(e){}}); state.charts=[];
  const renderers={hoje:renderHoje,vistoria:renderVistoria,moldes:renderMoldes,alertas:renderAlertas,relatorios:renderRelatorios,configuracoes:renderConfiguracoes};
  renderers[state.page]();
}
function openModal(title, html){ $('#modal-title').textContent=title; $('#modal-body').innerHTML=html; $('#modal').classList.remove('hidden'); }
function closeModal(){ $('#modal').classList.add('hidden'); $('#modal-body').innerHTML=''; }

/* ---------- persistência ---------- */
const GENERATED=['desvio_seg','desvio_percentual','eficiencia_percentual','desvio_injecao_seg','desvio_recalque_seg','desvio_peso_kg','desvio_peso_percentual'];
async function saveRecord(table, record){
  const clean={...record}; GENERATED.forEach(k=>delete clean[k]);
  const autorField={vistorias_qualidade:'registrado_por',relatorios_ia:'criado_por'}[table];
  if(autorField && state.mode==='supabase' && state.user?.id && !clean[autorField]) clean[autorField]=state.user.id;
  if(state.mode==='demo'){
    const arr=state.data[table]; const i=arr.findIndex(x=>x.id===clean.id);
    if(i>=0) arr[i]={...arr[i],...clean}; else arr.push(clean);
    saveDemo(); return clean;
  }
  let q;
  if(clean.id && byId(table,clean.id)) q=state.supabase.from(table).update(clean).eq('id',clean.id).select().single();
  else q=state.supabase.from(table).insert(clean).select().single();
  const {data,error}=await q; if(error) throw error;
  const arr=state.data[table]; const i=arr.findIndex(x=>x.id===data.id);
  if(i>=0) arr[i]=data; else arr.push(data);
  return data;
}
async function deleteRecord(table,id){
  if(state.mode==='demo'){ state.data[table]=state.data[table].filter(x=>x.id!==id); saveDemo(); return; }
  const {error}=await state.supabase.from(table).delete().eq('id',id); if(error) throw error;
  state.data[table]=state.data[table].filter(x=>x.id!==id);
}
function deviation(atual,padrao){ return atual==null||padrao==null?null:Number(atual)-Number(padrao); }
function avg(vals){ const v=vals.filter(x=>x!==null&&x!==undefined&&Number.isFinite(Number(x))).map(Number); return v.length?v.reduce((a,b)=>a+b,0)/v.length:null; }
function download(name, content, type='text/plain;charset=utf-8'){
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([content],{type})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const _libPromises={};
function loadLib(src){
  if(!_libPromises[src]) _libPromises[src]=new Promise((resolve,reject)=>{
    const sc=document.createElement('script'); sc.src=src;
    sc.onload=resolve;
    sc.onerror=()=>{ delete _libPromises[src]; reject(new Error('Não consegui carregar a biblioteca. Verifique a internet e tente de novo.')); };
    document.head.appendChild(sc);
  });
  return _libPromises[src];
}
async function ensureChart(){ if(!window.Chart) await loadLib('https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js'); }
async function ensurePng(){ if(!window.html2canvas) await loadLib('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'); }
async function ensurePdf(){
  if(!window.jspdf) await loadLib('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  if(!window.jspdf.jsPDF.API.autoTable) await loadLib('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
}
async function exportElementPng(elId,name){
  const el=document.getElementById(elId); if(!el) return toast('Nada para exportar.',true);
  try{ await ensurePng(); }catch(err){ return toast(err.message,true); }
  const canvas=await html2canvas(el,{scale:2,backgroundColor:'#ffffff'});
  const a=document.createElement('a'); a.href=canvas.toDataURL('image/png'); a.download=name; a.click();
}
async function exportPdf(title, head, body, name){
  try{ await ensurePdf(); }catch(err){ return toast(err.message,true); }
  const doc=new window.jspdf.jsPDF({orientation:'landscape'});
  doc.setFontSize(16); doc.text(title,14,16); doc.setFontSize(10); doc.text('Data: '+dateBR(state.date),14,23);
  doc.autoTable({head:[head],body,startY:28,styles:{fontSize:8},headStyles:{fillColor:[79,70,229]}});
  doc.save(name);
}

/* ---------- QUALIDADE: helpers de vistoria ---------- */
const RESULTADOS=[['aprovado','Aprovado'],['observacao','Observação'],['reprovado','Reprovado']];
const CODIGOS_PARADA=['01','02','03','04','05','06','07','08','09'];
function vistoriasDoTurno(){
  return (state.data.vistorias_qualidade||[])
    .filter(v=>v.data===state.date && v.turno_id===state.turnoId)
    .sort((a,b)=>String(a.criado_em||'').localeCompare(String(b.criado_em||'')));
}
function moldeCodigoDe(v){ return v.molde_id ? (byId('moldes',v.molde_id)?.codigo||v.molde_codigo_texto||'') : (v.molde_codigo_texto||''); }
function pecaNomeDe(v){
  if(v.peca_id) return byId('pecas',v.peca_id)?.nome||'';
  const m=v.molde_id?byId('moldes',v.molde_id):null;
  return m?.peca_id ? (byId('pecas',m.peca_id)?.nome||'') : (m?.nome||'');
}
function horaDe(v){ const d=v.criado_em?new Date(v.criado_em):null; return d&&!isNaN(d)?d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'—'; }
function resultadoBadge(r){
  const cls=r==='aprovado'?'green':r==='reprovado'?'red':'amber';
  const label=(RESULTADOS.find(x=>x[0]===r)||[])[1]||r||'—';
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}
function gruposRonda(){
  const grupos={};
  vistoriasDoTurno().forEach(v=>{
    const key=v.maquina_id+'|'+(v.molde_id||('texto:'+String(v.molde_codigo_texto||'').trim().toLowerCase()));
    (grupos[key]=grupos[key]||[]).push(v);
  });
  return Object.values(grupos).map(lista=>lista.sort((a,b)=>(a.numero_vistoria||0)-(b.numero_vistoria||0)||String(a.criado_em||'').localeCompare(String(b.criado_em||''))));
}
function diffVals(antes,depois){
  const d=(a,b)=>a==null||b==null?null:Number(b)-Number(a);
  return {ciclo:d(antes.ciclo_atual_seg,depois.ciclo_atual_seg),
    injecao:d(antes.tempo_injecao_atual_seg,depois.tempo_injecao_atual_seg),
    recalque:d(antes.tempo_recalque_atual_seg,depois.tempo_recalque_atual_seg),
    peso:d(antes.peso_atual_kg,depois.peso_atual_kg)};
}
function temDiferenca(d){ return Object.values(d).some(x=>x!==null&&Math.abs(x)>0.0001); }
function diferencasRonda(){
  return gruposRonda().filter(g=>g.length>=2).map(g=>({v1:g[0],v2:g[1],diff:diffVals(g[0],g[1])}))
    .filter(x=>temDiferenca(x.diff));
}
function diferencasContinuidade(){
  // 1ª vistoria deste turno contra a última vistoria do turno anterior,
  // somente se máquina e molde forem os mesmos. Nunca contra o padrão.
  const todas=(state.data.vistorias_qualidade||[]).slice()
    .sort((a,b)=>String(a.criado_em||'').localeCompare(String(b.criado_em||'')));
  const saida=[];
  gruposRonda().forEach(g=>{
    const v1=g[0];
    const anteriores=todas.filter(v=>v.id!==v1.id && v.maquina_id===v1.maquina_id
      && (v.molde_id||null)===(v1.molde_id||null)
      && String(v.molde_codigo_texto||'').trim().toLowerCase()===String(v1.molde_codigo_texto||'').trim().toLowerCase()
      && !(v.data===state.date&&v.turno_id===state.turnoId)
      && String(v.criado_em||'')<String(v1.criado_em||''));
    const anterior=anteriores[anteriores.length-1];
    if(!anterior) return;
    const diff=diffVals(anterior,v1);
    if(temDiferenca(diff)) saida.push({anterior,v1,diff});
  });
  return saida;
}
function maquinasSemVistoria(){
  const vistas=new Set(vistoriasDoTurno().map(v=>v.maquina_id));
  return sortBy(active('maquinas').filter(m=>!vistas.has(m.id)),m=>m.codigo);
}
function downloadCsv(name,head,rows){
  const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  download(name,'\ufeff'+[head,...rows].map(r=>r.map(q).join(';')).join('\n'),'text/csv;charset=utf-8');
}
function fmtDiff(v,dec=2){ return v===null||v===undefined?'—':(v>0?'+':'')+fmt(v,dec); }

/* ---------- HOJE (qualidade) ---------- */
function kpi(value,label,cls=''){ return `<div class="card kpi-card"><div class="kpi ${cls}">${esc(value)}</div><div class="kpi-label">${esc(label)}</div></div>`; }
function goPage(page){ state.page=page; renderPage(); window.scrollTo(0,0); }
function goVistoriaMaquina(maquinaId){ state.preselectMaquina=maquinaId; goPage('vistoria'); }
function renderHoje(){
  const vs=vistoriasDoTurno();
  const maquinas=active('maquinas');
  const vistoriadas=new Set(vs.map(v=>v.maquina_id));
  const comSegunda=new Set(gruposRonda().filter(g=>g.length>=2).map(g=>g[0].maquina_id));
  const sem=maquinasSemVistoria();
  const alertas=diferencasRonda().length+diferencasContinuidade().length;
  const reprovadas=vs.filter(v=>v.resultado_visual==='reprovado').length;
  const observacoes=vs.filter(v=>v.resultado_visual==='observacao').length;
  $('#page-content').innerHTML=`
  <div class="kpi-grid hoje-kpis">
    ${kpi(vistoriadas.size+'/'+maquinas.length,'Máquinas vistoriadas')}
    ${kpi(sem.length,'Sem vistoria',sem.length?'amber':'green')}
    ${kpi(comSegunda.size,'Com 2ª vistoria','green')}
    ${kpi(alertas,'Alertas de diferença',alertas?'red':'green')}
    ${kpi(reprovadas,'Reprovadas',reprovadas?'red':'green')}
    ${kpi(observacoes,'Com observação',observacoes?'amber':'green')}
  </div>
  <div class="card"><h3>Atalhos da ronda</h3>
    <div class="stack">
      <button class="btn primary big atalho" onclick="goPage('vistoria')">Nova vistoria</button>
      <button class="btn big atalho atalho-claro" onclick="goPage('alertas')">Ver alertas de diferença</button>
      <button class="btn big atalho atalho-claro" onclick="goPage('relatorios')">Folha do dia e relatórios</button>
      <button class="btn big atalho atalho-claro" onclick="generateReport('qualidade_dia')">Gerar resumo do turno com IA</button>
    </div></div>
  <div class="card"><h3>Máquinas sem vistoria neste turno</h3>
    ${sem.length?`<div class="chip-grid">${sem.map(m=>`<button class="chip-maquina" onclick="goVistoriaMaquina('${esc(m.id)}')">${esc(m.codigo)}${m.setor?`<span>Setor ${esc(m.setor)}</span>`:''}</button>`).join('')}</div>
      <p class="muted small-text">Toque numa máquina para começar a vistoria dela.</p>`
      :'<p class="muted">Todas as máquinas ativas já foram vistoriadas neste turno.</p>'}
  </div>
  <div class="card"><h3>Últimas vistorias</h3>
    ${vs.length?vs.slice(-8).reverse().map(v=>`<div class="row-line"><span><strong>Máq. ${esc(byId('maquinas',v.maquina_id)?.codigo||'')}</strong> · Molde ${esc(moldeCodigoDe(v)||'—')} · ${esc(v.numero_vistoria||1)}ª vistoria</span><span>${resultadoBadge(v.resultado_visual)} <span class="muted">${horaDe(v)}</span></span></div>`).join('')
      :'<p class="muted">Nenhuma vistoria registrada neste turno ainda.</p>'}
  </div>`;
}

/* ---------- VISTORIA (inspetor só registra: sem padrão, sem diferença) ---------- */
function renderVistoria(){
  const maqs=sortBy(active('maquinas'),m=>m.codigo);
  const moldes=sortBy(active('moldes'),m=>m.codigo);
  const vs=sortBy(vistoriasDoTurno(),v=>byId('maquinas',v.maquina_id)?.codigo);
  const preselect=state.preselectMaquina||''; state.preselectMaquina=null;
  state.vistoriaResultado=state.vistoriaResultado||'aprovado';
  $('#page-content').innerHTML=`
  <div class="segmented">
    <button onclick="openConfigForm('maquinas')"><span class="seg-plus">+</span> Cadastrar Máquina</button>
    <button onclick="openConfigForm('moldes')"><span class="seg-plus">+</span> Cadastrar Molde</button>
  </div>
  <div class="card">
    <div class="pair-grid">
    <label>Máquina
      <select id="vq-maquina"><option value="">Selecione a máquina</option>
      ${maqs.map(m=>`<option value="${esc(m.id)}" ${m.id===preselect?'selected':''}>Máquina ${esc(m.codigo)}${m.marca?' · '+esc(m.marca):''}${m.setor?' · Setor '+esc(m.setor):''}</option>`).join('')}</select></label>
    <label>Número do molde
      <input id="vq-molde" list="vq-moldes" inputmode="numeric" placeholder="Digite o número" oninput="mostrarPecaMolde()">
      <datalist id="vq-moldes">${moldes.map(m=>`<option value="${esc(m.codigo)}">${esc(m.peca_id?byId('pecas',m.peca_id)?.nome||m.nome:m.nome)}</option>`).join('')}</datalist></label>
    </div>
    <p id="vq-peca" class="muted small-text"></p>
    <label>Resultado visual</label>
    <div class="resultado-grid" role="group" aria-label="Resultado visual">
      ${RESULTADOS.map(([v,l])=>`<button type="button" class="resultado-btn ${v} ${state.vistoriaResultado===v?'selected':''}" data-resultado="${v}" onclick="selecionarResultado('${v}')">${l}</button>`).join('')}
    </div>
    <div class="pair-grid">
    <label>Ciclo atual (s) <input id="vq-ciclo" inputmode="decimal" placeholder="ex.: 12,5"></label>
    <label>Peso atual (kg) <input id="vq-peso" inputmode="decimal" placeholder="ex.: 0,077"></label>
    </div>
    <div class="pair-grid">
    <label>Injeção atual (s) <input id="vq-injecao" inputmode="decimal"></label>
    <label>Recalque atual (s) <input id="vq-recalque" inputmode="decimal"></label>
    </div>
    <label>Código de parada (se estiver parada)</label>
    <div class="codigo-grid" role="group" aria-label="Código de parada">
      ${CODIGOS_PARADA.map(c=>`<button type="button" class="codigo-btn ${state.vistoriaCodigo===c?'selected':''}" data-codigo="${c}" onclick="selecionarCodigo('${c}')">${c}</button>`).join('')}
    </div>
    <p class="muted small-text">Sem código = produzindo. Toque de novo no código para limpar.</p>
    <label>Observação <textarea id="vq-obs" rows="2" placeholder="O que você viu na peça/máquina..."></textarea></label>
    <label>Foto do apontamento (opcional)
      <input id="vq-foto" type="file" accept="image/*" capture="environment" onchange="lerFotoVistoria(this)"></label>
    <div id="vq-foto-preview">${state.vistoriaFoto?`<img class="foto-preview" src="${state.vistoriaFoto}" alt="Foto do apontamento">`:''}</div>
    <button class="btn green big full" onclick="salvarVistoria()">${state.editingVistoriaId?'Salvar alterações da vistoria':'Salvar vistoria'}</button>
    ${state.editingVistoriaId?'<button class="btn ghost full" onclick="cancelarEdicaoVistoria()">Cancelar edição</button>':''}
  </div>
  <div class="segmented export-segmented">
    <button onclick="exportElementPng('vistoria-registros','vistorias-${state.date}.png')">GERAR IMAGEM</button>
    <button onclick="exportVistoriasCsv()">CSV</button>
    <button onclick="exportVistoriasPdf()">PDF</button>
  </div>
  <div class="card table-card" id="vistoria-registros">
    <div class="red-header">VISTORIAS - ${esc(byId('turnos',state.turnoId)?.nome||'TURNO').toUpperCase()} · ${dateBR(state.date)}</div>
    <div class="table-wrap"><table class="status-table">
      <thead><tr><th>Máq.</th><th>Molde / Peça</th><th>Vistoria</th><th>Ciclo (s)</th><th>Peso (kg)</th><th>Resultado</th><th>Ações</th></tr></thead>
      <tbody>
      ${vs.length?vs.map(v=>`<tr class="${v.resultado_visual==='reprovado'?'row-alert':''}">
          <td class="num"><strong>${esc(byId('maquinas',v.maquina_id)?.codigo||'')}</strong><span class="cell-sub">${horaDe(v)}</span></td>
          <td class="num">${esc(moldeCodigoDe(v)||'—')}${pecaNomeDe(v)?`<span class="cell-sub">${esc(pecaNomeDe(v))}</span>`:''}${v.codigo_parada?`<span class="cell-sub">Código ${esc(v.codigo_parada)}</span>`:''}</td>
          <td class="num">${esc(v.numero_vistoria||1)}ª</td>
          <td class="num">${fmt(v.ciclo_atual_seg)}</td>
          <td class="num">${fmt(v.peso_atual_kg,3)}</td>
          <td>${resultadoBadge(v.resultado_visual)}${v.observacao?`<span class="cell-sub">${esc(v.observacao)}</span>`:''}</td>
          <td class="actions"><button class="mini-btn" title="Editar" aria-label="Editar vistoria da máquina ${esc(byId('maquinas',v.maquina_id)?.codigo||'')}" onclick="editarVistoria('${esc(v.id)}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg></button><button class="mini-btn danger" title="Excluir" aria-label="Excluir vistoria da máquina ${esc(byId('maquinas',v.maquina_id)?.codigo||'')}" onclick="excluirVistoria('${esc(v.id)}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></td>
        </tr>`).join(''):'<tr><td colspan="7" class="empty">Nenhuma vistoria neste turno ainda.</td></tr>'}
      </tbody>
    </table></div>
  </div>`;
  mostrarPecaMolde();
}
function mostrarPecaMolde(){
  const el=$('#vq-peca'); if(!el) return;
  const codigo=($('#vq-molde')?.value||'').trim();
  const molde=active('moldes').find(m=>String(m.codigo).trim()===codigo);
  el.textContent=!codigo?'':molde?('Peça: '+(molde.peca_id?byId('pecas',molde.peca_id)?.nome||molde.nome:molde.nome)):'Molde não cadastrado: pode salvar mesmo assim.';
}
function selecionarResultado(v){
  state.vistoriaResultado=v;
  $$('.resultado-btn').forEach(b=>b.classList.toggle('selected',b.dataset.resultado===v));
}
function selecionarCodigo(c){
  state.vistoriaCodigo=state.vistoriaCodigo===c?null:c;
  $$('.codigo-btn').forEach(b=>b.classList.toggle('selected',b.dataset.codigo===state.vistoriaCodigo));
}
function lerFotoVistoria(input){
  const file=input.files?.[0]; if(!file) return;
  const img=new Image();
  img.onload=()=>{
    const max=1024, escala=Math.min(1,max/Math.max(img.width,img.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(img.width*escala); canvas.height=Math.round(img.height*escala);
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    state.vistoriaFoto=canvas.toDataURL('image/jpeg',0.72);
    URL.revokeObjectURL(img.src);
    const prev=$('#vq-foto-preview');
    if(prev) prev.innerHTML=`<img class="foto-preview" src="${state.vistoriaFoto}" alt="Foto do apontamento">`;
  };
  img.onerror=()=>toast('Não consegui ler essa foto.',true);
  img.src=URL.createObjectURL(file);
}
async function salvarVistoria(){
  const maquinaId=$('#vq-maquina').value;
  if(!maquinaId) return toast('Selecione a máquina.',true);
  const codigoMolde=$('#vq-molde').value.trim();
  if(!codigoMolde) return toast('Digite o número do molde.',true);
  const numericos=[['#vq-ciclo','Ciclo atual'],['#vq-peso','Peso atual'],['#vq-injecao','Injeção atual'],['#vq-recalque','Recalque atual']];
  for(const [id,label] of numericos){
    const raw=$(id).value.trim(); if(!raw) continue;
    const v=num(raw);
    if(v===null||v<=0) return toast(label+' precisa ser um número maior que zero (ex.: 12,5). Confira o valor digitado.',true);
  }
  const molde=active('moldes').find(m=>String(m.codigo).trim()===codigoMolde)||null;
  const existente=state.editingVistoriaId?byId('vistorias_qualidade',state.editingVistoriaId):null;
  const numero=existente?.numero_vistoria
    || (vistoriasDoTurno().filter(v=>v.maquina_id===maquinaId).length+1);
  try{
    await saveRecord('vistorias_qualidade',{
      id:existente?.id||uid(),data:state.date,turno_id:state.turnoId,maquina_id:maquinaId,
      molde_id:molde?.id||null,molde_codigo_texto:codigoMolde,peca_id:molde?.peca_id||null,
      numero_vistoria:numero,resultado_visual:state.vistoriaResultado||'aprovado',
      situacao:state.vistoriaCodigo?'parada':'produzindo',codigo_parada:state.vistoriaCodigo||null,
      ciclo_atual_seg:num($('#vq-ciclo').value),tempo_injecao_atual_seg:num($('#vq-injecao').value),
      tempo_recalque_atual_seg:num($('#vq-recalque').value),peso_atual_kg:num($('#vq-peso').value),
      observacao:$('#vq-obs').value.trim()||null,foto_url:state.vistoriaFoto||existente?.foto_url||null,
      criado_em:existente?.criado_em||new Date().toISOString()});
    const eraEdicao=!!existente;
    state.editingVistoriaId=null; state.vistoriaCodigo=null; state.vistoriaFoto=null; state.vistoriaResultado='aprovado';
    if(!molde) toast('Vistoria finalizada. Aguardando reconfirmação.');
    else toast(eraEdicao?'Vistoria atualizada.':'Vistoria salva.');
    const proxima=maquinasSemVistoria()[0];
    if(!eraEdicao&&proxima) state.preselectMaquina=proxima.id;
    renderPage(); window.scrollTo(0,0);
  }catch(err){ toast('Erro ao salvar: '+err.message,true); }
}
function editarVistoria(id){
  const v=byId('vistorias_qualidade',id); if(!v) return;
  state.editingVistoriaId=id; state.vistoriaResultado=v.resultado_visual||'aprovado';
  state.vistoriaCodigo=v.codigo_parada||null; state.vistoriaFoto=v.foto_url||null;
  renderPage();
  const set=(sel,val)=>{const el=$(sel); if(el) el.value=val==null?'':String(val).replace('.',',');};
  $('#vq-maquina').value=v.maquina_id||''; $('#vq-molde').value=moldeCodigoDe(v);
  set('#vq-ciclo',v.ciclo_atual_seg); set('#vq-peso',v.peso_atual_kg);
  set('#vq-injecao',v.tempo_injecao_atual_seg); set('#vq-recalque',v.tempo_recalque_atual_seg);
  $('#vq-obs').value=v.observacao||''; mostrarPecaMolde(); window.scrollTo(0,0);
}
function cancelarEdicaoVistoria(){
  state.editingVistoriaId=null; state.vistoriaCodigo=null; state.vistoriaFoto=null; state.vistoriaResultado='aprovado';
  renderPage();
}
async function excluirVistoria(id){
  if(!confirm('Excluir esta vistoria?')) return;
  const copia={...byId('vistorias_qualidade',id)};
  try{
    await deleteRecord('vistorias_qualidade',id); renderPage();
    toastAction('Vistoria excluída.','Desfazer',async()=>{
      try{ await saveRecord('vistorias_qualidade',copia); toast('Vistoria restaurada.'); renderPage(); }
      catch(err){ toast('Erro ao restaurar: '+err.message,true); }
    });
  }catch(err){ toast('Erro: '+err.message,true); }
}
const VISTORIA_HEAD=['Máquina','Setor','Molde','Peça','Vistoria','Hora','Resultado','Situação','Código parada','Ciclo atual (s)','Injeção atual (s)','Recalque atual (s)','Peso atual (kg)','Observação'];
function vistoriaExportRows(lista){
  return sortBy(lista||vistoriasDoTurno(),v=>byId('maquinas',v.maquina_id)?.codigo).map(v=>{
    const m=byId('maquinas',v.maquina_id);
    return [m?.codigo||'',m?.setor||'',moldeCodigoDe(v),pecaNomeDe(v),(v.numero_vistoria||1)+'ª',horaDe(v),
      (RESULTADOS.find(x=>x[0]===v.resultado_visual)||[])[1]||v.resultado_visual||'',
      v.situacao==='parada'?'Parada':'Produzindo',v.codigo_parada||'',
      fmt(v.ciclo_atual_seg),fmt(v.tempo_injecao_atual_seg),fmt(v.tempo_recalque_atual_seg),fmt(v.peso_atual_kg,3),
      v.observacao||''];
  });
}
function exportVistoriasCsv(){ downloadCsv('vistorias-'+state.date+'.csv',VISTORIA_HEAD,vistoriaExportRows()); }
function exportVistoriasPdf(){ exportPdf('Vistorias da Qualidade',VISTORIA_HEAD,vistoriaExportRows(),'vistorias-'+state.date+'.pdf'); }

/* ---------- MOLDES (padrões do molde, visão da qualidade) ---------- */
function renderMoldes(){
  const moldes=sortBy(state.data.moldes||[],m=>m.codigo);
  $('#page-content').innerHTML=`
  <div class="toolbar">
    <input id="molde-search" placeholder="Buscar molde ou peça…" oninput="filterMoldeRows(this.value)">
    <span class="spacer"></span>
    <button class="btn primary" onclick="openConfigForm('moldes')">Novo molde</button>
    <button class="btn secondary" onclick="openConfigForm('pecas')">Nova peça</button>
  </div>
  <div class="card table-card"><div class="table-wrap"><table class="config-table">
    <thead><tr><th>Número</th><th>Peça / nome</th><th>Ciclo padrão (s)</th><th>Injeção padrão (s)</th><th>Recalque padrão (s)</th><th>Peso padrão (kg)</th><th>Ativo</th><th>Ações</th></tr></thead>
    <tbody>
    ${moldes.length?moldes.map(m=>`<tr class="molde-row">
      <td data-label="Número"><strong>${esc(m.codigo)}</strong></td>
      <td data-label="Peça / nome">${esc(m.peca_id?byId('pecas',m.peca_id)?.nome||m.nome:m.nome)}</td>
      <td data-label="Ciclo padrão (s)">${fmt(m.ciclo_padrao_seg)}</td>
      <td data-label="Injeção padrão (s)">${fmt(m.tempo_injecao_padrao_seg)}</td>
      <td data-label="Recalque padrão (s)">${fmt(m.tempo_recalque_padrao_seg)}</td>
      <td data-label="Peso padrão (kg)">${fmt(m.peso_padrao_kg,3)}</td>
      <td data-label="Ativo">${m.ativo===false?'Não':'Sim'}</td>
      <td class="actions-cell"><button class="btn secondary small" onclick="openConfigForm('moldes','${esc(m.id)}')">Editar</button></td>
    </tr>`).join(''):'<tr><td colspan="8" class="empty">Nenhum molde cadastrado.</td></tr>'}
    </tbody></table></div></div>
  <p class="muted small-text">Padrões ficam aqui e nos relatórios da gestora. Na tela de vistoria o inspetor só registra o valor atual.</p>`;
}
function filterMoldeRows(q){
  $$('.molde-row').forEach(tr=>tr.style.display=tr.textContent.toLowerCase().includes(q.toLowerCase())?'':'none');
}

/* ---------- ALERTAS (diferença 1ª x 2ª e continuidade, nunca contra padrão) ---------- */
function alertaRows(lista,tipo){
  return lista.map(x=>{
    const base=tipo==='ronda'?x.v1:x.anterior, atual=tipo==='ronda'?x.v2:x.v1;
    return [byId('maquinas',atual.maquina_id)?.codigo||'',moldeCodigoDe(atual),pecaNomeDe(atual),
      fmt(base.ciclo_atual_seg),fmt(atual.ciclo_atual_seg),fmtDiff(x.diff.ciclo),
      fmt(base.tempo_injecao_atual_seg),fmt(atual.tempo_injecao_atual_seg),fmtDiff(x.diff.injecao),
      fmt(base.tempo_recalque_atual_seg),fmt(atual.tempo_recalque_atual_seg),fmtDiff(x.diff.recalque),
      fmt(base.peso_atual_kg,3),fmt(atual.peso_atual_kg,3),fmtDiff(x.diff.peso,3)];
  });
}
const ALERTA_HEAD=['Máquina','Molde','Peça','Ciclo antes (s)','Ciclo depois (s)','Dif. ciclo (s)','Injeção antes (s)','Injeção depois (s)','Dif. injeção (s)','Recalque antes (s)','Recalque depois (s)','Dif. recalque (s)','Peso antes (kg)','Peso depois (kg)','Dif. peso (kg)'];
function alertaTable(titulo,lista,tipo,vazio){
  const rows=alertaRows(lista,tipo);
  return `<div class="card table-card"><h3>${esc(titulo)}</h3>
  ${rows.length?`<div class="table-wrap"><table>
    <thead><tr><th>Máq.</th><th>Molde</th><th>Dif. ciclo (s)</th><th>Dif. injeção (s)</th><th>Dif. recalque (s)</th><th>Dif. peso (kg)</th></tr></thead>
    <tbody>${lista.map(x=>{const atual=tipo==='ronda'?x.v2:x.v1;return `<tr class="row-alert">
      <td><strong>${esc(byId('maquinas',atual.maquina_id)?.codigo||'')}</strong></td>
      <td>${esc(moldeCodigoDe(atual))}${pecaNomeDe(atual)?`<span class="cell-sub">${esc(pecaNomeDe(atual))}</span>`:''}</td>
      <td>${fmtDiff(x.diff.ciclo)}</td><td>${fmtDiff(x.diff.injecao)}</td>
      <td>${fmtDiff(x.diff.recalque)}</td><td>${fmtDiff(x.diff.peso,3)}</td></tr>`;}).join('')}
    </tbody></table></div>`
    :`<p class="muted">${esc(vazio)}</p>`}
  </div>`;
}
function renderAlertas(){
  const ronda=diferencasRonda(), continuidade=diferencasContinuidade();
  $('#page-content').innerHTML=`
  <div class="segmented export-segmented">
    <button onclick="exportAlertasCsv()">CSV</button>
    <button onclick="exportAlertasPdf()">PDF</button>
    <button onclick="generateReport('diferencas')">Analisar com IA</button>
  </div>
  ${alertaTable('Diferença na ronda — 2ª vistoria menos 1ª (mesmo molde)',ronda,'ronda','Nenhuma diferença entre 1ª e 2ª vistoria neste turno. Alerta só aparece quando há diferença.')}
  ${alertaTable('Continuidade — 1ª deste turno menos última do turno anterior (mesmo molde)',continuidade,'continuidade','Nenhuma diferença de continuidade para mostrar. É preciso a 1ª vistoria deste turno e uma vistoria anterior da mesma máquina com o mesmo molde.')}
  <p class="muted small-text">Diferença é sempre vistoria contra vistoria do mesmo molde, nunca contra o padrão do cadastro.</p>`;
}
function exportAlertasCsv(){
  downloadCsv('alertas-diferenca-'+state.date+'.csv',['Tipo',...ALERTA_HEAD],
    [...alertaRows(diferencasRonda(),'ronda').map(r=>['Ronda 2ª-1ª',...r]),
     ...alertaRows(diferencasContinuidade(),'continuidade').map(r=>['Continuidade',...r])]);
}
function exportAlertasPdf(){
  exportPdf('Alertas de diferença',ALERTA_HEAD,
    [...alertaRows(diferencasRonda(),'ronda'),...alertaRows(diferencasContinuidade(),'continuidade')],
    'alertas-diferenca-'+state.date+'.pdf');
}


/* ---------- RELATÓRIOS DE IA ---------- */
function reportSnapshot(tipo){
  const vs=vistoriasDoTurno();
  const sem=maquinasSemVistoria();
  const ronda=diferencasRonda(), continuidade=diferencasContinuidade();
  const linhaAlerta=(x,tipoAlerta)=>{
    const atual=tipoAlerta==='ronda'?x.v2:x.v1;
    return {tipo:tipoAlerta,maquina:byId('maquinas',atual.maquina_id)?.codigo||'',
      molde:moldeCodigoDe(atual),peca:pecaNomeDe(atual),
      diferenca_ciclo_seg:x.diff.ciclo,diferenca_injecao_seg:x.diff.injecao,
      diferenca_recalque_seg:x.diff.recalque,diferenca_peso_kg:x.diff.peso};
  };
  return {tipo,periodo:{inicio:state.date,fim:state.date},
    turno:byId('turnos',state.turnoId)?.nome||null,
    maquinas_ativas:active('maquinas').length,
    maquinas_vistoriadas:new Set(vs.map(v=>v.maquina_id)).size,
    sem_vistoria:sem.map(m=>m.codigo),
    total_vistorias:vs.length,
    aprovadas:vs.filter(v=>v.resultado_visual==='aprovado').length,
    com_observacao:vs.filter(v=>v.resultado_visual==='observacao').length,
    reprovadas:vs.filter(v=>v.resultado_visual==='reprovado').length,
    paradas:vs.filter(v=>v.situacao==='parada').map(v=>({maquina:byId('maquinas',v.maquina_id)?.codigo||'',codigo_parada:v.codigo_parada,observacao:v.observacao||null})),
    alertas:[...ronda.map(x=>linhaAlerta(x,'ronda_2a_menos_1a')),...continuidade.map(x=>linhaAlerta(x,'continuidade_turno_anterior'))],
    vistorias:sortBy(vs,v=>byId('maquinas',v.maquina_id)?.codigo).map(v=>({
      maquina:byId('maquinas',v.maquina_id)?.codigo||'',molde:moldeCodigoDe(v),peca:pecaNomeDe(v),
      numero_vistoria:v.numero_vistoria,hora:horaDe(v),resultado_visual:v.resultado_visual,
      situacao:v.situacao,codigo_parada:v.codigo_parada,ciclo_atual_seg:v.ciclo_atual_seg,
      tempo_injecao_atual_seg:v.tempo_injecao_atual_seg,tempo_recalque_atual_seg:v.tempo_recalque_atual_seg,
      peso_atual_kg:v.peso_atual_kg,observacao:v.observacao||null}))};
}
function localReport(tipo,snap){
  const rodape='\n\n_Gerado localmente sem chave de IA. Configure a chave do Gemini para análise completa._';
  const alertas=snap.alertas.length
    ? snap.alertas.map(a=>`- Máquina ${a.maquina}, molde ${a.molde} (${a.tipo}): dif. ciclo ${fmtDiff(a.diferenca_ciclo_seg)} s, injeção ${fmtDiff(a.diferenca_injecao_seg)} s, recalque ${fmtDiff(a.diferenca_recalque_seg)} s, peso ${fmtDiff(a.diferenca_peso_kg,3)} kg.`).join('\n')
    : '- Nenhuma diferença entre vistorias do mesmo molde.';
  if(tipo==='diferencas'){
    return `# Diferenças entre vistorias — ${dateBR(snap.periodo.inicio)}${snap.turno?' · '+snap.turno:''}\n\n`+
    `## Alertas\n${alertas}\n\nDiferença é vistoria contra vistoria do mesmo molde (2ª menos 1ª e continuidade do turno anterior), nunca contra o padrão.`+rodape;
  }
  return `# Resumo da qualidade — ${dateBR(snap.periodo.inicio)}${snap.turno?' · '+snap.turno:''}\n\n`+
  `## Ronda\nMáquinas vistoriadas: ${snap.maquinas_vistoriadas}/${snap.maquinas_ativas}. Vistorias: ${snap.total_vistorias}. `+
  `Aprovadas: ${snap.aprovadas}. Com observação: ${snap.com_observacao}. Reprovadas: ${snap.reprovadas}.\n`+
  (snap.sem_vistoria.length?`Sem vistoria: ${snap.sem_vistoria.join(', ')}.\n`:'Todas as máquinas ativas foram vistoriadas.\n')+
  `\n## Alertas de diferença\n${alertas}\n`+
  (snap.paradas.length?`\n## Paradas registradas\n${snap.paradas.map(p=>`- Máquina ${p.maquina}: código ${p.codigo_parada||'—'}${p.observacao?' — '+p.observacao:''}`).join('\n')}\n`:'')+rodape;
}
async function generateReport(tipo){
  const snap=reportSnapshot(tipo);
  const titulo={qualidade_dia:'Resumo da qualidade do turno',diferencas:'Análise de diferenças entre vistorias'}[tipo]||'Relatório';
  openModal(titulo,'<p class="muted">Gerando análise…</p>');
  let conteudo, modelo='resumo-local';
  const key=localStorage.getItem(GEMINI_KEY);
  try{
    if(key||localStorage.getItem(GEMINI_PROXY_KEY)){
      const prompt=`Você é analista sênior de qualidade de injeção plástica. Gere em português um relatório técnico e direto do tipo ${tipo}, com resumo executivo, evidências, máquinas/moldes que pedem atenção, causas prováveis e ações imediatas e preventivas. Regras: diferença é sempre vistoria contra vistoria do mesmo molde, nunca contra padrão; não invente valores nem significados dos códigos de parada 01 a 09; use somente estes dados:\n${JSON.stringify(snap,null,2)}`;
      const model=localStorage.getItem(GEMINI_MODEL_KEY)||'gemini-3.5-flash-lite';
      conteudo=await callGemini(key,model,prompt); modelo=model;
      if(!conteudo) throw new Error('Resposta vazia da IA');
    } else conteudo=localReport(tipo,snap);
    const saved=await saveRecord('relatorios_ia',{id:uid(),tipo,titulo,periodo_inicio:snap.periodo.inicio,periodo_fim:snap.periodo.fim,
      maquina_id:null,conteudo_md:conteudo,dados_snapshot:snap,modelo,criado_em:new Date().toISOString()});
    openModal(titulo,`<div class="report">${esc(conteudo)}</div><div class="toolbar" style="margin-top:14px">
      <button class="btn cyan" onclick="exportReport('${esc(saved.id)}','txt')">Exportar TXT</button>
      <button class="btn secondary" onclick="exportReport('${esc(saved.id)}','md')">Exportar Markdown</button>
      <button class="btn red" onclick="exportReport('${esc(saved.id)}','pdf')">Exportar PDF</button></div>
      <p class="muted small-text">Relatório salvo em Relatórios.</p>`);
  }catch(err){ openModal(titulo,`<p class="badge red">Erro</p><p>${esc(err.message)}</p>`); }
}


async function callGemini(key,model,prompt){
  const proxy=localStorage.getItem(GEMINI_PROXY_KEY);
  if(proxy){
    const headers={'Content-Type':'application/json'};
    if(state.mode==='supabase'&&state.supabase){
      const {data}=await state.supabase.auth.getSession();
      if(data.session?.access_token)headers.Authorization='Bearer '+data.session.access_token;
      const cfg=connectionConfig(); if(cfg)headers.apikey=cfg.supabaseAnonKey;
    }
    const resp=await fetch(proxy,{method:'POST',headers,body:JSON.stringify({model,input:prompt})});
    const json=await resp.json().catch(()=>({}));
    if(!resp.ok)throw new Error('Proxy IA HTTP '+resp.status+': '+(json.error?.message||json.error||'erro'));
    return extractGeminiText(json);
  }
  try{
    const resp=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',
      {method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key,'Api-Revision':'2026-05-20'},
       body:JSON.stringify({model,input:prompt,store:false})});
    const json=await resp.json().catch(()=>({}));
    if(!resp.ok)throw new Error('Gemini HTTP '+resp.status+': '+(json.error?.message||JSON.stringify(json).slice(0,300)));
    return extractGeminiText(json);
  }catch(err){
    if(!(err instanceof TypeError))throw err;
    // A Interactions API pode bloquear CORS no navegador; generateContent
    // do mesmo modelo é o caminho compatível com chamada direta do browser.
    const resp=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',
      {method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
       body:JSON.stringify({contents:[{parts:[{text:prompt}]}]})});
    const json=await resp.json().catch(()=>({}));
    if(!resp.ok)throw new Error('Gemini HTTP '+resp.status+': '+(json.error?.message||'erro'));
    return extractGeminiText(json);
  }
}
function extractGeminiText(json){
  if(typeof json.output_text==='string'&&json.output_text.trim())return json.output_text;
  const texts=[];
  const walk=(node,inModelOutput=false)=>{
    if(!node||typeof node!=='object')return;
    const here=inModelOutput||node.type==='model_output';
    if(here&&typeof node.text==='string')texts.push(node.text);
    Object.values(node).forEach(v=>walk(v,here));
  };
  walk(json);
  if(texts.length)return texts.join('\n');
  return json.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
}
async function testGemini(){
  const key=$('#cfg-gemini')?.value.trim()||localStorage.getItem(GEMINI_KEY);
  const model=$('#cfg-gemini-model')?.value.trim()||localStorage.getItem(GEMINI_MODEL_KEY)||'gemini-3.5-flash-lite';
  if(!key&&!localStorage.getItem(GEMINI_PROXY_KEY))return toast('Informe a chave do Gemini ou a URL do proxy.',true);
  try{
    const text=await callGemini(key,model,'Responda só: OK');
    toast('Gemini OK ('+model+'): '+text.slice(0,80));
  }catch(err){ toast('Gemini falhou: '+err.message,true); }
}
/* ---------- RELATÓRIOS / FOLHA DO DIA ---------- */
const FOLHA_HEAD=['Máquina','Setor','Molde','Peça',
  '1ª hora','1ª resultado','1ª ciclo (s)','1ª injeção (s)','1ª recalque (s)','1ª peso (kg)','1ª código',
  '2ª hora','2ª resultado','2ª ciclo (s)','2ª injeção (s)','2ª recalque (s)','2ª peso (kg)','2ª código',
  'Dif. ciclo 2ª-1ª (s)','Dif. injeção (s)','Dif. recalque (s)','Dif. peso (kg)',
  'Continuidade dif. ciclo (s)','Continuidade dif. peso (kg)','Observações'];
function folhaDoDiaRows(){
  const continuidade={};
  diferencasContinuidade().forEach(x=>{ continuidade[x.v1.maquina_id]=x.diff; });
  const grupos=gruposRonda().sort((a,b)=>String(byId('maquinas',a[0].maquina_id)?.codigo||'')
    .localeCompare(String(byId('maquinas',b[0].maquina_id)?.codigo||''),'pt-BR',{numeric:true}));
  const cel=v=>v?[horaDe(v),(RESULTADOS.find(x=>x[0]===v.resultado_visual)||[])[1]||'',
    fmt(v.ciclo_atual_seg),fmt(v.tempo_injecao_atual_seg),fmt(v.tempo_recalque_atual_seg),
    fmt(v.peso_atual_kg,3),v.codigo_parada||'']:['','','','','','',''];
  return grupos.map(g=>{
    const v1=g[0], v2=g[1]||null, m=byId('maquinas',v1.maquina_id);
    const diff=v2?diffVals(v1,v2):{ciclo:null,injecao:null,recalque:null,peso:null};
    const cont=continuidade[v1.maquina_id]||{ciclo:null,peso:null};
    return [m?.codigo||'',m?.setor||'',moldeCodigoDe(v1),pecaNomeDe(v1),
      ...cel(v1),...cel(v2),
      fmtDiff(diff.ciclo),fmtDiff(diff.injecao),fmtDiff(diff.recalque),fmtDiff(diff.peso,3),
      fmtDiff(cont.ciclo),fmtDiff(cont.peso,3),
      g.map(v=>v.observacao).filter(Boolean).join(' | ')];
  });
}
function exportFolhaCsv(){ downloadCsv('folha-do-dia-qualidade-'+state.date+'.csv',FOLHA_HEAD,folhaDoDiaRows()); }
function exportFolhaPdf(){ exportPdf('Folha do dia — Qualidade',FOLHA_HEAD,folhaDoDiaRows(),'folha-do-dia-qualidade-'+state.date+'.pdf'); }
function exportVistoriaNumeroCsv(numero){
  const lista=vistoriasDoTurno().filter(v=>(v.numero_vistoria||1)===numero);
  downloadCsv(numero+'a-vistoria-'+state.date+'.csv',VISTORIA_HEAD,vistoriaExportRows(lista));
}
function renderRelatorios(){
  const reps=sortBy(state.data.relatorios_ia||[],r=>r.criado_em).reverse();
  const rows=folhaDoDiaRows();
  $('#page-content').innerHTML=`
    <div class="segmented export-segmented">
      <button onclick="exportFolhaCsv()">FOLHA DO DIA CSV</button>
      <button onclick="exportFolhaPdf()">FOLHA DO DIA PDF</button>
      <button onclick="exportElementPng('folha-dia','folha-do-dia-${state.date}.png')">IMAGEM</button>
    </div>
    <div class="segmented export-segmented">
      <button onclick="exportVistoriaNumeroCsv(1)">1ª VISTORIA CSV</button>
      <button onclick="exportVistoriaNumeroCsv(2)">2ª VISTORIA CSV</button>
      <button onclick="exportAlertasCsv()">ALERTAS CSV</button>
    </div>
    <div class="card table-card" id="folha-dia">
      <div class="red-header">FOLHA DO DIA — QUALIDADE · ${esc(byId('turnos',state.turnoId)?.nome||'TURNO').toUpperCase()} · ${dateBR(state.date)}</div>
      <div class="table-wrap"><table class="status-table">
        <thead><tr><th>Máq.</th><th>Molde / Peça</th><th>1ª ciclo / peso</th><th>2ª ciclo / peso</th><th>Dif. ciclo</th><th>Dif. peso</th><th>Resultado</th></tr></thead>
        <tbody>${rows.length?gruposRonda().sort((a,b)=>String(byId('maquinas',a[0].maquina_id)?.codigo||'').localeCompare(String(byId('maquinas',b[0].maquina_id)?.codigo||''),'pt-BR',{numeric:true})).map(g=>{
          const v1=g[0],v2=g[1]||null,diff=v2?diffVals(v1,v2):null;
          return `<tr class="${diff&&temDiferenca(diff)?'row-alert':''}">
            <td class="num"><strong>${esc(byId('maquinas',v1.maquina_id)?.codigo||'')}</strong></td>
            <td class="num">${esc(moldeCodigoDe(v1))}${pecaNomeDe(v1)?`<span class="cell-sub">${esc(pecaNomeDe(v1))}</span>`:''}</td>
            <td class="num">${fmt(v1.ciclo_atual_seg)} s<span class="cell-sub">${fmt(v1.peso_atual_kg,3)} kg</span></td>
            <td class="num">${v2?fmt(v2.ciclo_atual_seg)+' s':'—'}${v2?`<span class="cell-sub">${fmt(v2.peso_atual_kg,3)} kg</span>`:''}</td>
            <td class="num">${diff?fmtDiff(diff.ciclo):'—'}</td>
            <td class="num">${diff?fmtDiff(diff.peso,3):'—'}</td>
            <td>${resultadoBadge(v2?.resultado_visual||v1.resultado_visual)}</td></tr>`;}).join('')
          :'<tr><td colspan="7" class="empty">Nenhuma vistoria neste turno ainda.</td></tr>'}
        </tbody></table></div>
    </div>
    <div class="card">
      <div class="stack">
        <button class="btn primary big rel-gerar" onclick="generateReport('qualidade_dia')">Resumo da qualidade com IA</button>
        <button class="btn big rel-gerar rel-claro" onclick="generateReport('diferencas')">Diferenças entre vistorias com IA</button>
      </div>
      <p class="muted small-text">Análise usa somente os registros persistidos deste turno; sem chave do Gemini, gera o resumo local determinístico.</p>
    </div>
    <div class="card"><h3>Relatórios salvos</h3>${reps.length?`<div class="list">${reps.map(r=>`
      <div class="list-item"><span><strong>${esc(r.titulo)}</strong><br><span class="muted small-text">${esc(r.tipo)} · ${dateBR(r.periodo_inicio)} a ${dateBR(r.periodo_fim)} · ${esc(r.modelo||'')}</span></span>
      <span class="rel-acoes"><button class="btn primary" onclick="viewReport('${esc(r.id)}')">Abrir</button>
      <button class="btn rel-claro" onclick="exportReport('${esc(r.id)}','txt')">TXT</button>
      <button class="btn rel-claro" onclick="exportReport('${esc(r.id)}','pdf')">PDF</button></span></div>`).join('')}</div>`
      :'<p class="muted">Nenhum relatório salvo ainda.</p>'}</div>`;
}

function viewReport(id){ const r=byId('relatorios_ia',id); if(r)openModal(r.titulo,`<div class="report">${esc(r.conteudo_md)}</div>`); }
async function exportReport(id,format){
  const r=byId('relatorios_ia',id); if(!r)return;
  const base='relatorio-'+r.tipo+'-'+(r.periodo_inicio||state.date);
  if(format==='pdf'){
    try{ await ensurePdf(); }catch(err){ return toast(err.message,true); }
    const doc=new window.jspdf.jsPDF(); doc.setFontSize(15); doc.text(r.titulo,14,16);
    doc.setFontSize(10); const lines=doc.splitTextToSize(r.conteudo_md.replace(/[#*_]/g,''),180);
    let y=26; lines.forEach(line=>{ if(y>282){doc.addPage();y=16;} doc.text(line,14,y); y+=5; }); doc.save(base+'.pdf');
  } else download(base+'.'+format,r.conteudo_md,format==='md'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8');
}

/* ---------- CONFIGURAÇÕES / CADASTROS ---------- */
function opts(table,labelFn){ return active(table).map(x=>({value:x.id,label:labelFn(x)})); }
const CONFIG_DEFS={
  operadores:{title:'Operadores',table:'operadores',columns:[['nome','Nome'],['funcao','Função'],['hora_inicio_trabalho','Início'],['hora_intervalo','Intervalo'],['ativo','Ativo']],
    fields:[['nome','Nome','text',1],['matricula','Matrícula','text'],['funcao','Função','select',1,['operador','trocador','lider','treinador','supervisor']],
      ['turno_id','Turno','select',0,()=>opts('turnos',t=>t.nome)],['hora_inicio_trabalho','Hora de início','time'],['hora_intervalo','Hora do intervalo','time'],
      ['duracao_intervalo_min','Duração intervalo (min)','number'],['trocador_responsavel_id','Trocador responsável','select',0,()=>opts('operadores',o=>o.nome)],['ativo','Ativo','checkbox']]},
  maquinas:{title:'Máquinas',table:'maquinas',columns:[['codigo','Número'],['marca','Marca'],['setor','Setor'],['ativo','Ativo']],
    fields:[['codigo','Número','text',1],['nome','Nome','text',1],['marca','Marca','text'],['setor','Setor','text'],['ordem_exibicao','Ordem de exibição','number'],['ativo','Ativo','checkbox']]},
  pecas:{title:'Peças',table:'pecas',columns:[['codigo','Código'],['nome','Nome'],['ativo','Ativo']],
    fields:[['codigo','Código','text'],['nome','Nome','text',1],['ativo','Ativo','checkbox']]},
  moldes:{title:'Moldes',table:'moldes',columns:[['codigo','Número'],['nome','Peça / nome'],['ciclo_padrao_seg','Ciclo padrão'],['tempo_injecao_padrao_seg','Injeção padrão'],['tempo_recalque_padrao_seg','Recalque padrão'],['peso_padrao_kg','Peso padrão kg'],['ativo','Ativo']],
    fields:[['codigo','Número do molde','text',1],['nome','Nome / peça','text',1],['peca_id','Peça vinculada','select',0,()=>opts('pecas',p=>p.nome)],['cavidades','Cavidades','number'],
      ['ciclo_padrao_seg','Ciclo padrão (s)','decimal'],['tempo_injecao_padrao_seg','Tempo de injeção padrão (s)','decimal'],
      ['tempo_recalque_padrao_seg','Tempo de recalque padrão (s)','decimal'],['peso_padrao_kg','Peso padrão (kg)','decimal3'],['ativo','Ativo','checkbox']]},
  turnos:{title:'Turnos',table:'turnos',columns:[['nome','Nome'],['hora_inicio','Início'],['hora_fim','Fim'],['duracao_intervalo_padrao_min','Intervalo padrão'],['ativo','Ativo']],
    fields:[['nome','Nome','text',1],['hora_inicio','Hora início','time',1],['hora_fim','Hora fim','time',1],['duracao_intervalo_padrao_min','Duração intervalo padrão (min)','number'],['ativo','Ativo','checkbox']]},
  maquina_molde:{title:'Máquina + Molde',table:'maquina_molde',columns:[['maquina_id','Máquina'],['molde_id','Molde'],['ciclo_padrao_seg','Ciclo padrão'],['ativo','Ativo']],
    fields:[['maquina_id','Máquina','select',1,()=>opts('maquinas',m=>m.codigo+' · '+(m.marca||''))],['molde_id','Molde','select',1,()=>opts('moldes',m=>m.codigo+' · '+m.nome)],
      ['ciclo_padrao_seg','Ciclo padrão nesta máquina (s)','decimal',1],['ativo','Ativo','checkbox']]}
};
function renderConfiguracoes(){
  const tabs=[...Object.keys(CONFIG_DEFS),'conexao'];
  const labels={...Object.fromEntries(Object.entries(CONFIG_DEFS).map(([k,v])=>[k,v.title])),conexao:'Conexão e IA'};
  let body='';
  if(state.configTab==='conexao'){
    const cfg=connectionConfig()||{};
    body=`<div class="card"><h3>Conexão Supabase</h3><p class="muted">Rode os SQLs da pasta <strong>sql/</strong> (001 a 004 da base e o 005 da qualidade), crie o usuário da qualidade em Authentication → Users e desative cadastro público. Depois salve aqui a URL e a chave anon e recarregue a página para entrar com login.</p>
      <div class="form-grid">
        <label class="wide">URL do projeto <input id="cfg-url" value="${esc(cfg.supabaseUrl||'')}" placeholder="https://xxxx.supabase.co"></label>
        <label class="wide">Chave anon <input id="cfg-anon" value="${esc(cfg.supabaseAnonKey||'')}" placeholder="eyJ..."></label>
        <label class="wide">Chave API Gemini (opcional, fica neste navegador) <input id="cfg-gemini" type="password" value="${esc(localStorage.getItem(GEMINI_KEY)||'')}"></label>
        <label class="wide">Modelo Gemini <input id="cfg-gemini-model" value="${esc(localStorage.getItem(GEMINI_MODEL_KEY)||'gemini-3.5-flash-lite')}"></label>
        <label class="wide">URL do proxy de IA no Supabase (opcional, resolve CORS) <input id="cfg-gemini-proxy" value="${esc(localStorage.getItem(GEMINI_PROXY_KEY)||'')}" placeholder="https://SEU-PROJETO.supabase.co/functions/v1/gemini-proxy"></label>
      </div><div class="toolbar" style="margin-top:16px"><button class="btn primary" onclick="saveConnection()">Salvar conexão e IA</button>
      <button class="btn secondary" onclick="testConnectionForm()">Testar Supabase</button>
      <button class="btn cyan" onclick="testGemini()">Testar Gemini</button>
      <button class="btn ghost" onclick="clearConnection()">Voltar ao modo demonstração</button>
      <button class="btn ghost" onclick="resetDemo()">Restaurar dados de demonstração</button></div></div>`;
  } else {
    const def=CONFIG_DEFS[state.configTab]; const rows=sortBy(state.data[def.table]||[],r=>r.codigo||r.nome);
    body=`<div class="toolbar"><input id="config-search" placeholder="Buscar…" oninput="filterConfigRows(this.value)"><span class="spacer"></span>
      <button class="btn primary" onclick="openConfigForm('${state.configTab}')">Novo cadastro</button></div>
      <div class="table-wrap"><table class="config-table"><thead><tr>${def.columns.map(c=>`<th>${esc(c[1])}</th>`).join('')}<th>Ações</th></tr></thead><tbody>
      ${rows.map(r=>`<tr class="config-row"><td colspan="1" class="hidden">${esc(JSON.stringify(r).toLowerCase())}</td>${def.columns.map(([k,label])=>`<td data-label="${esc(label)}">${esc(displayConfigValue(def.table,k,r[k]))}</td>`).join('')}
        <td class="actions-cell"><button class="btn secondary small" onclick="openConfigForm('${state.configTab}','${esc(r.id)}')">Editar</button>
        <button class="btn ghost small" onclick="toggleActive('${def.table}','${esc(r.id)}')">${r.ativo===false?'Ativar':'Desativar'}</button></td></tr>`).join('')
        ||`<tr><td colspan="${def.columns.length+1}" class="empty">Nenhum cadastro.</td></tr>`}
      </tbody></table></div>`;
  }
  const conta=`<div class="card account-card">
    <span><strong class="${state.mode==='demo'?'':'conta-ok'}">${state.mode==='demo'?'Modo demonstração local':'● Conectado ao Supabase'}</strong>
    ${state.user?.email?`<br><span class="muted small-text">${esc(state.user.email)}</span>`:''}</span>
    <span class="spacer"></span>
    ${state.mode==='supabase'?'<button class="btn sair-btn" onclick="sair()">Sair</button>':''}
  </div>`;
  $('#page-content').innerHTML=conta+`<div class="tabs">${tabs.map(t=>`<button class="${state.configTab===t?'active':''}" onclick="state.configTab='${t}';renderPage()">${esc(labels[t])}</button>`).join('')}</div>${body}`;
}
async function sair(){ await state.supabase.auth.signOut(); location.reload(); }
function displayConfigValue(table,key,value){
  if(value===null||value===undefined||value==='')return '—';
  if(key==='ativo')return value?'Sim':'Não';
  if(key==='maquina_id')return byId('maquinas',value)?.codigo||value;
  if(key==='molde_id')return byId('moldes',value)?.codigo||value;
  if(key.includes('hora_'))return timeShort(value);
  return value;
}
function filterConfigRows(q){ $$('.config-row').forEach(tr=>tr.style.display=tr.textContent.toLowerCase().includes(q.toLowerCase())?'':'none'); }
function openConfigForm(tab,id=null){
  const def=CONFIG_DEFS[tab]; const rec=id?byId(def.table,id):{ativo:true};
  const fields=def.fields.map(([key,label,type,required,options])=>{
    const val=rec?.[key]??'';
    if(type==='checkbox')return `<label class="check"><input id="cf-${key}" type="checkbox" ${val!==false?'checked':''}> ${esc(label)}</label>`;
    if(type==='select'){
      const list=typeof options==='function'?options():(options||[]).map(x=>({value:x,label:x}));
      return `<label>${esc(label)} <select id="cf-${key}" ${required?'required':''}><option value="">Selecione</option>${list.map(o=>`<option value="${esc(o.value)}" ${String(val)===String(o.value)?'selected':''}>${esc(o.label)}</option>`).join('')}</select></label>`;
    }
    const inputType=type.startsWith('decimal')||type==='number'?'number':type;
    const step=type==='decimal'?'0.01':type==='decimal3'?'0.001':'1';
    return `<label>${esc(label)} <input id="cf-${key}" type="${inputType}" ${inputType==='number'?`min="0" step="${step}"`:''} value="${esc(type==='time'?timeShort(val)==='—'?'':timeShort(val):val)}" ${required?'required':''}></label>`;
  }).join('');
  openModal((id?'Editar ':'Novo ')+def.title,`<form id="config-form"><div class="form-grid">${fields}</div>
    <div class="toolbar" style="margin-top:18px"><button class="btn primary" type="submit">Salvar</button>
    <button class="btn ghost" type="button" onclick="closeModal()">Cancelar</button></div></form>`);
  $('#config-form').addEventListener('submit',async e=>{
    e.preventDefault();
    try{
      for(const [key,label,type] of def.fields){
        if(!type.startsWith('decimal')) continue;
        const raw=$('#cf-'+key).value.trim(); if(!raw) continue;
        const v=num(raw);
        if(v===null||v<=0) return toast(label+' precisa ser um número maior que zero.',true);
      }
      const out={...(rec||{}),id:rec?.id||uid()};
      def.fields.forEach(([key,_label,type])=>{
        const el=$('#cf-'+key);
        out[key]=type==='checkbox'?el.checked:(type==='number'||type.startsWith('decimal'))?num(el.value):(el.value.trim()||null);
      });
      await saveRecord(def.table,out); closeModal(); toast('Cadastro salvo.'); renderTurnoSelect(); renderPage();
    }catch(err){ toast(err.message,true); }
  });
}
async function toggleActive(table,id){
  try{ const r=byId(table,id); await saveRecord(table,{...r,ativo:r.ativo===false}); renderTurnoSelect(); renderPage(); }
  catch(err){ toast(err.message,true); }
}
function openConnectionModal(fromLogin=false){
  state.page='configuracoes'; state.configTab='conexao';
  if(fromLogin){ state.mode='demo'; state.data=loadDemo(); enterApp(); }
  else renderPage();
}
async function testConnectionForm(){
  try{ const r=await testSupabaseConnection($('#cfg-url').value,$('#cfg-anon').value.trim());
    toast('Supabase OK: '+r.base+' · chave '+r.role);
  }catch(err){ toast(err.message,true); }
}
async function saveConnection(){
  const url=normalizeSupabaseUrl($('#cfg-url').value), anon=$('#cfg-anon').value.trim(), gemini=$('#cfg-gemini').value.trim();
  const model=$('#cfg-gemini-model').value.trim()||'gemini-3.5-flash-lite';
  if(gemini)localStorage.setItem(GEMINI_KEY,gemini); else localStorage.removeItem(GEMINI_KEY);
  localStorage.setItem(GEMINI_MODEL_KEY,model);
  const proxy=$('#cfg-gemini-proxy').value.trim(); if(proxy)localStorage.setItem(GEMINI_PROXY_KEY,proxy); else localStorage.removeItem(GEMINI_PROXY_KEY);
  if(url&&anon){
    try{ await testSupabaseConnection(url,anon); }catch(err){ return toast(err.message,true); }
    localStorage.setItem(CONN_KEY,JSON.stringify({supabaseUrl:url,supabaseAnonKey:anon}));
    toast('Conexão salva e testada. Recarregando para login…'); setTimeout(()=>location.reload(),700);
  }
  else toast('IA salva. Para conectar, preencha URL e chave anon.');
}
function clearConnection(){ localStorage.removeItem(CONN_KEY); toast('Conexão removida. Recarregando em demonstração…'); setTimeout(()=>location.reload(),700); }
function resetDemo(){ localStorage.removeItem(DEMO_KEY); state.data=loadDemo(); toast('Demonstração restaurada.'); renderPage(); }

document.addEventListener('DOMContentLoaded',()=>{
  init().catch(err=>{
    try{ showLogin(); }catch(e){}
    const el=document.querySelector('#login-error');
    if(el) el.textContent='Erro ao abrir o sistema: '+(err&&err.message?err.message:err)+'. Recarregue a página; se continuar, abra em demonstração local.';
  });
});
