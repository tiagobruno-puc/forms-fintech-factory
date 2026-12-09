/**
 * Banca final · Fintech Factory Develop
 * Backend em Google Apps Script: guarda avaliações e ranking numa planilha Google.
 *
 * Como instalar (detalhes no README do repositório):
 * 1. Crie uma planilha Google, abra Extensões > Apps Script e cole este arquivo.
 * 2. Rode a função `configurar` uma vez e autorize. Ela cria as abas e um código de coordenação.
 * 3. Implantar > Nova implantação > App da Web: executar como "Eu", acesso "Qualquer pessoa".
 * 4. Copie a URL do app da Web para o arquivo config.js do site.
 */

const ABA = {
  startups: 'Startups',
  avaliadores: 'Avaliadores',
  avaliacoes: 'Avaliacoes',
  ranking: 'Ranking',
  config: 'Config'
};
const N_CRIT = 5;
const CRITERIOS = [
  'Evolução e resultados alcançados na validação',
  'Qualidade da evidência de cliente',
  'Refino da proposta de valor',
  'Equipe',
  'Prontidão para o próximo estágio'
];
const REC = { sim: 'Sim, indicar', ressalvas: 'Com ressalvas', nao: 'Não indicar' };
const SEGMENTOS = ['Capital Hub', 'Tecnopuc', 'Badesul', 'Especialista de mercado', 'Investidor'];
const CONFIG_PADRAO = [
  ['peso_c1', 20, 'Peso (%) do critério 1: ' + CRITERIOS[0]],
  ['peso_c2', 20, 'Peso (%) do critério 2: ' + CRITERIOS[1]],
  ['peso_c3', 20, 'Peso (%) do critério 3: ' + CRITERIOS[2]],
  ['peso_c4', 20, 'Peso (%) do critério 4: ' + CRITERIOS[3]],
  ['peso_c5', 20, 'Peso (%) do critério 5: ' + CRITERIOS[4]],
  ['nota_corte', 7, 'Nota final mínima (0 a 10) para ser elegível'],
  ['media_minima_criterio', 2.5, 'Média mínima (1 a 5) em cada critério para ser elegível'],
  ['minimo_avaliacoes', 3, 'Número mínimo de avaliações completas por startup'],
  ['peso_ciclo', 0, 'Peso (%) da nota de desempenho no ciclo na nota final (0 = não usar)']
];
const CAB_AVAL = ['Atualizado em', 'Código', 'Avaliador', 'Representa', 'ID startup', 'Startup',
  'C1', 'C2', 'C3', 'C4', 'C5', 'Nota (0-10)', 'Recomendação',
  'Comentário C1', 'Comentário C2', 'Comentário C3', 'Comentário C4', 'Comentário C5', 'Comentário geral'];

/* ------------------------------------------------------------------ API */

function doGet() {
  return json({ ok: true, app: 'banca-fintech', versao: 1 });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, erro: 'Requisição inválida.' }); }
  try {
    const av = autenticar(req.codigo);
    if (!av) return json({ ok: false, erro: 'Código de acesso inválido.' });
    if (req.acao === 'entrar') {
      return json({ ok: true, avaliador: { nome: av.nome, representa: av.representa, admin: av.admin },
        startups: lerStartups(), config: lerConfig(), minhas: lerAvaliacoes(av.codigo) });
    }
    if (req.acao === 'salvar') {
      return json({ ok: true, salvoEm: salvar(av, req) });
    }
    if (req.acao === 'consolidado') {
      if (!av.admin) return json({ ok: false, erro: 'Acesso restrito à coordenação.' });
      return json({ ok: true, startups: lerStartups(), config: lerConfig(), avaliacoes: lerAvaliacoes(null) });
    }
    return json({ ok: false, erro: 'Ação desconhecida.' });
  } catch (err) {
    return json({ ok: false, erro: String(err && err.message || err) });
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------ leitura */

function aba(nome) {
  const sh = SpreadsheetApp.getActive().getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada. Rode a função configurar.');
  return sh;
}

function linhas(nome) {
  const sh = aba(nome);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}

function texto(v) { return String(v == null ? '' : v).trim(); }
function sim(v) { return /^(sim|s|x|true|1)$/i.test(texto(v)); }

function autenticar(codigo) {
  const c = texto(codigo).toUpperCase();
  if (!c) return null;
  const r = linhas(ABA.avaliadores).find(l => texto(l[0]).toUpperCase() === c);
  if (!r) return null;
  return { codigo: c, nome: texto(r[1]) || 'Avaliador', representa: texto(r[2]), admin: sim(r[3]) };
}

function lerStartups() {
  const sh = aba(ABA.startups);
  const rows = linhas(ABA.startups);
  const out = [];
  rows.forEach((l, i) => {
    const nome = texto(l[1]);
    if (!nome) return;
    let id = texto(l[0]);
    if (!id) { id = 'S' + Utilities.getUuid().slice(0, 6).toUpperCase(); sh.getRange(i + 2, 1).setValue(id); }
    const ciclo = l[3] === '' || l[3] == null ? null : Number(l[3]);
    out.push({ id: id, nome: nome, descricao: texto(l[2]), acomp: isNaN(ciclo) ? null : ciclo });
  });
  return out;
}

function lerConfig() {
  const m = {};
  linhas(ABA.config).forEach(l => { m[texto(l[0])] = Number(l[1]); });
  const v = (k, d) => (isNaN(m[k]) || m[k] === undefined ? d : m[k]);
  return {
    pesos: [1, 2, 3, 4, 5].map(i => v('peso_c' + i, 20)),
    limiar: v('nota_corte', 7),
    minCrit: v('media_minima_criterio', 2.5),
    quorum: v('minimo_avaliacoes', 3),
    pesoAcomp: v('peso_ciclo', 0)
  };
}

function recKey(label) {
  const t = texto(label);
  return Object.keys(REC).find(k => REC[k] === t) || '';
}

/** codigo = null devolve todas as avaliações; caso contrário, só as do avaliador, indexadas por startup. */
function lerAvaliacoes(codigo) {
  const rows = linhas(ABA.avaliacoes);
  const todas = rows.filter(l => texto(l[1])).map(l => ({
    codigo: texto(l[1]).toUpperCase(), avaliador: texto(l[2]), representa: texto(l[3]),
    sid: texto(l[4]), startup: texto(l[5]),
    s: [6, 7, 8, 9, 10].map(j => Number(l[j]) || 0),
    rec: recKey(l[12]), c: [13, 14, 15, 16, 17].map(j => texto(l[j])), obs: texto(l[18]),
    t: l[0] instanceof Date ? l[0].toISOString() : texto(l[0])
  }));
  if (codigo === null) return todas;
  const m = {};
  todas.filter(a => a.codigo === codigo).forEach(a => { m[a.sid] = { s: a.s, c: a.c, rec: a.rec, obs: a.obs, t: a.t }; });
  return m;
}

/* ------------------------------------------------------------ gravação */

function seguro(v, max) {
  let t = String(v == null ? '' : v).slice(0, max || 3000);
  if (/^[=+\-@]/.test(t)) t = "'" + t; // evita que texto vire fórmula
  return t;
}

function salvar(av, req) {
  const st = lerStartups().find(s => s.id === texto(req.startupId));
  if (!st) throw new Error('Startup não encontrada. Atualize a página.');
  const s = (req.s || []).slice(0, N_CRIT).map(x => { const n = Math.round(Number(x)); return n >= 1 && n <= 5 ? n : ''; });
  while (s.length < N_CRIT) s.push('');
  const c = (req.c || []).slice(0, N_CRIT).map(x => seguro(x, 2000));
  while (c.length < N_CRIT) c.push('');
  const rec = REC[req.rec] || '';
  const nota = notaAvaliacao(s, lerConfig().pesos);
  const agora = new Date();
  const linha = [agora, av.codigo, seguro(av.nome, 200), seguro(av.representa, 200), st.id, seguro(st.nome, 200)].concat(s, [nota == null ? '' : round2(nota), rec], c, [seguro(req.obs, 3000)]);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = aba(ABA.avaliacoes);
    const n = sh.getLastRow();
    let alvo = -1;
    if (n >= 2) {
      const chaves = sh.getRange(2, 2, n - 1, 4).getValues();
      alvo = chaves.findIndex(k => texto(k[0]).toUpperCase() === av.codigo && texto(k[3]) === st.id);
    }
    if (alvo >= 0) sh.getRange(alvo + 2, 1, 1, linha.length).setValues([linha]);
    else sh.appendRow(linha);
    SpreadsheetApp.flush();
    atualizarRanking();
  } finally {
    lock.releaseLock();
  }
  return agora.toISOString();
}

/* ------------------------------------------------------------- cálculo */

function round2(x) { return Math.round(x * 100) / 100; }

function notaAvaliacao(s, pesos) {
  if (s.some(v => !(v >= 1 && v <= 5))) return null;
  let soma = 0, tot = 0;
  s.forEach((v, i) => { soma += v * pesos[i]; tot += pesos[i]; });
  if (tot <= 0) { tot = N_CRIT; soma = s.reduce((a, b) => a + b, 0); }
  return soma / tot * 2;
}

function consolidar(startups, avaliacoes, cfg) {
  const pa = Math.min(Math.max(cfg.pesoAcomp || 0, 0), 100) / 100;
  return startups.map(st => {
    const evs = avaliacoes.filter(a => a.sid === st.id)
      .map(a => Object.assign({}, a, { nota: notaAvaliacao(a.s, cfg.pesos) }))
      .filter(a => a.nota != null);
    const k = evs.length;
    const banca = k ? evs.reduce((x, a) => x + a.nota, 0) / k : null;
    const desvio = k > 1 ? Math.sqrt(evs.reduce((x, a) => x + Math.pow(a.nota - banca, 2), 0) / (k - 1)) : 0;
    const medias = [0, 1, 2, 3, 4].map(i => (k ? evs.reduce((x, a) => x + a.s[i], 0) / k : null));
    const ciclo = st.acomp;
    const final = banca == null ? null : (ciclo != null && pa > 0 ? banca * (1 - pa) + ciclo * pa : banca);
    const recs = { sim: 0, ressalvas: 0, nao: 0 };
    evs.forEach(a => { if (recs[a.rec] != null) recs[a.rec]++; });
    let situacao = 'Aguardando (' + k + '/' + cfg.quorum + ')';
    let elegivel = false;
    if (k >= cfg.quorum) {
      const minimo = Math.min.apply(null, medias);
      if (final >= cfg.limiar && minimo >= cfg.minCrit) { situacao = 'Elegível para indicação'; elegivel = true; }
      else situacao = final < cfg.limiar ? 'Abaixo da nota de corte' : 'Critério abaixo do mínimo';
    }
    return { startup: st, evs: evs, k: k, banca: banca, desvio: desvio, medias: medias, ciclo: ciclo,
      final: final, recs: recs, situacao: situacao, elegivel: elegivel, divergencia: desvio > 1.5 };
  }).sort((a, b) => (b.final == null ? -1 : b.final) - (a.final == null ? -1 : a.final));
}

function atualizarRanking() {
  const cfg = lerConfig();
  const rows = consolidar(lerStartups(), lerAvaliacoes(null), cfg);
  const sh = aba(ABA.ranking);
  sh.clearContents();
  const cab = ['Posição', 'Startup', 'Nota final', 'Nota da banca', 'Nota do ciclo',
    'C1 média', 'C2 média', 'C3 média', 'C4 média', 'C5 média',
    'Avaliações', 'Desvio-padrão', 'Sim', 'Com ressalvas', 'Não', 'Situação', 'Divergência alta'];
  const dados = rows.map((r, i) => [r.k ? i + 1 : '', seguro(r.startup.nome, 200),
    r.final == null ? '' : round2(r.final), r.banca == null ? '' : round2(r.banca), r.ciclo == null ? '' : r.ciclo]
    .concat(r.medias.map(m => (m == null ? '' : round2(m))),
      [r.k, r.k > 1 ? round2(r.desvio) : '', r.recs.sim, r.recs.ressalvas, r.recs.nao, r.situacao, r.divergencia ? 'Sim' : '']));
  sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
  if (dados.length) sh.getRange(2, 1, dados.length, cab.length).setValues(dados);
  const nota = 'Atualizado em ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') +
    '. Nota da avaliação = média ponderada (1-5) x 2. Elegível: ao menos ' + cfg.quorum + ' avaliações, nota final >= ' +
    cfg.limiar + ' e nenhum critério com média abaixo de ' + cfg.minCrit + '. A indicação ao Scale é deliberação da banca (item 17.3).';
  sh.getRange(dados.length + 3, 1).setValue(nota).setFontStyle('italic');
  sh.setFrozenRows(1);
}

/* ------------------------------------------------- instalação e menu */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Banca')
    .addItem('Atualizar ranking', 'atualizarRanking')
    .addItem('Gerar códigos para avaliadores sem código', 'gerarCodigos')
    .addSeparator()
    .addItem('Configurar planilha (primeira vez)', 'configurar')
    .addToUi();
}

function novoCodigo(existentes) {
  const alfa = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = ''; for (let i = 0; i < 6; i++) c += alfa.charAt(Math.floor(Math.random() * alfa.length)); } while (existentes.has(c));
  existentes.add(c);
  return c;
}

function gerarCodigos() {
  const sh = aba(ABA.avaliadores);
  const rows = linhas(ABA.avaliadores);
  const existentes = new Set(rows.map(l => texto(l[0]).toUpperCase()).filter(Boolean));
  let n = 0;
  rows.forEach((l, i) => {
    if (!texto(l[0]) && texto(l[1])) { sh.getRange(i + 2, 1).setValue(novoCodigo(existentes)); n++; }
  });
  try { SpreadsheetApp.getUi().alert(n ? n + ' código(s) gerado(s) na aba Avaliadores.' : 'Todos os avaliadores já têm código.'); } catch (e) {}
}

function criarAba(ss, nome, cabecalho) {
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function configurar() {
  const ss = SpreadsheetApp.getActive();
  const st = criarAba(ss, ABA.startups, ['ID', 'Nome', 'Descrição', 'Nota do ciclo (0-10, opcional)']);
  const av = criarAba(ss, ABA.avaliadores, ['Código', 'Nome', 'Representa', 'Coordenação (SIM/NÃO)']);
  criarAba(ss, ABA.avaliacoes, CAB_AVAL);
  criarAba(ss, ABA.ranking, ['Posição', 'Startup', 'Nota final']);
  const cf = criarAba(ss, ABA.config, ['Chave', 'Valor', 'Descrição']);

  if (cf.getLastRow() < 2) cf.getRange(2, 1, CONFIG_PADRAO.length, 3).setValues(CONFIG_PADRAO);
  av.getRange('C2:C500').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(SEGMENTOS, true).setAllowInvalid(true).build());
  av.getRange('D2:D500').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO'], true).build());
  st.getRange('D2:D500').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(0, 10).setAllowInvalid(false).build());

  let msg = 'Planilha configurada.';
  if (av.getLastRow() < 2) {
    const codigo = novoCodigo(new Set());
    av.getRange(2, 1, 1, 4).setValues([[codigo, 'Coordenação da banca', 'Capital Hub', 'SIM']]);
    msg += '\n\nCódigo de acesso da coordenação: ' + codigo + '\n(está na aba Avaliadores; troque o nome se quiser).';
  }
  msg += '\n\nPróximos passos: cadastre as startups na aba Startups e os avaliadores na aba Avaliadores, depois use Banca > Gerar códigos.';
  ['Página1', 'Sheet1', 'Planilha1'].forEach(n => { const s = ss.getSheetByName(n); if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s); });
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}
