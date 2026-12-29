'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const root = path.join(__dirname, '..', 'qualidade');

const elements = {};
function el(sel) {
  if (!elements[sel]) {
    elements[sel] = {
      innerHTML: '', textContent: '', value: '', className: '', style: {}, dataset: {},
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener() {}, appendChild() {}, click() {},
    };
  }
  return elements[sel];
}
const storage = {};
const sandbox = {
  console, setTimeout, clearTimeout, URL, Blob: class {}, Image: class {},
  structuredClone: globalThis.structuredClone,
  crypto: require('crypto').webcrypto,
  navigator: {},
  location: { protocol: 'file:', reload() {} },
  localStorage: {
    getItem: k => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: k => { delete storage[k]; },
  },
  document: {
    addEventListener() {},
    querySelector: sel => el(sel),
    querySelectorAll: () => [],
    createElement: () => el('created-' + Math.random()),
    head: { appendChild() {} },
    body: {},
  },
  confirm: () => true,
  scrollTo() {},
  fetch: async () => { throw new Error('sem rede no teste'); },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const seed = fs.readFileSync(path.join(root, 'js/seed-data.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
vm.runInContext(seed, sandbox);
vm.runInContext(app + `
;globalThis.__t = { state, diferencasRonda, diferencasContinuidade, maquinasSemVistoria,
  folhaDoDiaRows, reportSnapshot, localReport, vistoriaExportRows, salvarVistoria,
  renderHoje, renderVistoria, renderMoldes, renderAlertas, renderRelatorios,
  renderConfiguracoes, selecionarResultado, selecionarCodigo, loadDemo };`, sandbox);

const t = sandbox.__t;
let falhas = 0;
function check(nome, cond, extra = '') {
  console.log((cond ? 'OK  ' : 'FALHA ') + nome + (extra ? ' — ' + extra : ''));
  if (!cond) falhas++;
}

t.state.mode = 'demo';
t.state.data = t.loadDemo();
t.state.date = '2026-12-29';
t.state.turnoId = 'turno-2';
check('seed demo carrega cadastros', t.state.data.maquinas.length === 30 && t.state.data.moldes.length === 35);
check('seed sem tabelas do líder', !('presencas_dia' in t.state.data) && Array.isArray(t.state.data.vistorias_qualidade));

const base = { turno_id: 'turno-2', maquina_id: 'maq-01', molde_id: 'molde-16', molde_codigo_texto: '16',
  peca_id: null, resultado_visual: 'aprovado', situacao: 'produzindo', codigo_parada: null,
  tempo_injecao_atual_seg: 2.0, tempo_recalque_atual_seg: 3.0, observacao: null, foto_url: null };
t.state.data.vistorias_qualidade = [
  { ...base, id: 'v-ant', data: '2026-12-28', numero_vistoria: 2, ciclo_atual_seg: 9.5, peso_atual_kg: 0.075, criado_em: '2026-12-28T20:00:00.000Z' },
  { ...base, id: 'v1', data: '2026-12-29', numero_vistoria: 1, ciclo_atual_seg: 10, peso_atual_kg: 0.077, criado_em: '2026-12-29T15:00:00.000Z' },
  { ...base, id: 'v2', data: '2026-12-29', numero_vistoria: 2, ciclo_atual_seg: 11, peso_atual_kg: 0.080, resultado_visual: 'observacao', criado_em: '2026-12-29T19:00:00.000Z' },
];

const ronda = t.diferencasRonda();
check('diferença ronda 2ª-1ª', ronda.length === 1 && Math.abs(ronda[0].diff.ciclo - 1) < 1e-9 && Math.abs(ronda[0].diff.peso - 0.003) < 1e-9,
  JSON.stringify(ronda[0] && ronda[0].diff));
const cont = t.diferencasContinuidade();
check('continuidade 1ª x turno anterior', cont.length === 1 && Math.abs(cont[0].diff.ciclo - 0.5) < 1e-9 && Math.abs(cont[0].diff.peso - 0.002) < 1e-9,
  JSON.stringify(cont[0] && cont[0].diff));
check('sem vistoria = 29 máquinas', t.maquinasSemVistoria().length === 29);
const folha = t.folhaDoDiaRows();
check('folha do dia 1 linha com diferenças', folha.length === 1 && folha[0][18] === '+1,00' && folha[0][21] === '+0,003',
  JSON.stringify(folha[0] && folha[0].slice(18, 24)));
const snap = t.reportSnapshot('qualidade_dia');
check('snapshot IA determinístico', snap.total_vistorias === 2 && snap.alertas.length === 2 && snap.sem_vistoria.length === 29);
check('relatório local gera texto', t.localReport('qualidade_dia', snap).includes('Resumo da qualidade'));
check('export vistorias 2 linhas', t.vistoriaExportRows().length === 2);

for (const [nome, fn, trecho] of [
  ['renderHoje', t.renderHoje, 'Máquinas sem vistoria'],
  ['renderVistoria', t.renderVistoria, 'Código de parada'],
  ['renderMoldes', t.renderMoldes, 'Peso padrão'],
  ['renderAlertas', t.renderAlertas, 'Diferença na ronda'],
  ['renderRelatorios', t.renderRelatorios, 'FOLHA DO DIA'],
  ['renderConfiguracoes', t.renderConfiguracoes, 'Operadores'],
]) {
  el('#page-content').innerHTML = '';
  fn();
  check(nome, el('#page-content').innerHTML.includes(trecho));
}
t.renderVistoria();
check('vistoria não mostra padrão ao inspetor',
  !el('#page-content').innerHTML.includes('Padrão') && !el('#page-content').innerHTML.includes('Dif.'));

(async () => {
  // Salvar vistoria com molde não cadastrado: não trava, aguarda reconfirmação.
  t.state.page = 'vistoria';
  el('#vq-maquina').value = 'maq-02';
  el('#vq-molde').value = '999';
  el('#vq-ciclo').value = '12,5';
  el('#vq-peso').value = '0,077';
  el('#vq-injecao').value = '';
  el('#vq-recalque').value = '';
  el('#vq-obs').value = 'rebarba leve';
  t.selecionarResultado('observacao');
  t.selecionarCodigo('03');
  await t.salvarVistoria();
  const salva = t.state.data.vistorias_qualidade.find(v => v.maquina_id === 'maq-02');
  check('molde não cadastrado salva sem travar', !!salva && salva.molde_id === null && salva.molde_codigo_texto === '999');
  check('valores com vírgula convertidos', salva && salva.ciclo_atual_seg === 12.5 && salva.peso_atual_kg === 0.077);
  check('código 03 = parada', salva && salva.codigo_parada === '03' && salva.situacao === 'parada');
  check('mensagem de reconfirmação', el('#toast').textContent.includes('Aguardando reconfirmação'), el('#toast').textContent);
  check('demo persistiu no localStorage', Object.keys(storage).some(k => k.includes('qualidade')));

  // Segunda vistoria na mesma máquina vira 2ª.
  el('#vq-maquina').value = 'maq-02';
  el('#vq-molde').value = '999';
  el('#vq-ciclo').value = '13';
  el('#vq-peso').value = '0,078';
  el('#vq-injecao').value = ''; el('#vq-recalque').value = ''; el('#vq-obs').value = '';
  await t.salvarVistoria();
  const segunda = t.state.data.vistorias_qualidade.filter(v => v.maquina_id === 'maq-02');
  check('segunda vistoria numerada', segunda.length === 2 && segunda[1].numero_vistoria === 2);

  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS TESTES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch(err => { console.error('ERRO NO TESTE', err); process.exit(1); });
