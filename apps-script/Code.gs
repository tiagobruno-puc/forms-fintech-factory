/**
 * Banca final · Fintech Factory Develop
 * Backend em Google Apps Script: guarda avaliações, startups, regras e ranking numa planilha Google.
 *
 * Como instalar (detalhes no README do repositório):
 * 1. Crie uma planilha Google, abra Extensões > Apps Script, cole este arquivo e salve.
 * 2. Volte à planilha e recarregue a página. Use o menu Banca > Configurar planilha e defina os tokens.
 * 3. Implantar > Nova implantação > App da Web: executar como "Eu", acesso "Qualquer pessoa".
 * 4. Copie a URL do app da Web para o arquivo config.js do site.
 *
 * Os tokens (coordenação e avaliadores) ficam nas propriedades do script (não aparecem na planilha nem no código).
 */

const ABA = { startups: 'Startups', avaliacoes: 'Avaliacoes', ranking: 'Ranking', config: 'Config' };
const N_CRIT = 5;
const CRITERIOS = [
  'Evolução e resultados alcançados na validação',
  'Qualidade da evidência de cliente',
  'Refino da proposta de valor',
  'Equipe',
  'Prontidão para o próximo estágio'
];
const REC = { sim: 'Sim, indicar', ressalvas: 'Com ressalvas', nao: 'Não indicar' };
const CONFIG_CHAVES = [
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
const CAB_AVAL = ['Atualizado em', 'ID avaliador', 'Avaliador', 'Empresa', 'ID startup', 'Startup',
  'C1', 'C2', 'C3', 'C4', 'C5', 'Nota (0-10)', 'Recomendação',
  'Comentário C1', 'Comentário C2', 'Comentário C3', 'Comentário C4', 'Comentário C5', 'Comentário geral'];

/* ------------------------------------------------------------------ API */

function doGet() {
  return json({ ok: true, app: 'banca-fintech', versao: 2 });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, erro: 'Requisição inválida.' }); }
  try {
    const acao = String(req.acao || '');
    if (acao === 'entrar' || acao === 'salvar') {
      const av = avaliador(req);
      if (acao === 'entrar') {
        return json({ ok: true, avaliador: { nome: av.nome, empresa: av.empresa },
          startups: lerStartups(), config: lerConfig(), minhas: lerAvaliacoes(av.id) });
      }
      return json({ ok: true, salvoEm: salvar(av, req) });
    }
    if (acao.indexOf('admin_') === 0) {
      verificarToken(req.token);
      if (acao === 'admin_entrar' || acao === 'admin_dados') {
        return json({ ok: true, startups: lerStartups(), config: lerConfig(), avaliacoes: lerAvaliacoes(null) });
      }
      comLock(() => {
        if (acao === 'admin_startup_add') adicionarStartup(req.nome, req.descricao);
        else if (acao === 'admin_startup_del') removerStartup(req.id);
        else if (acao === 'admin_startup_ciclo') notaCiclo(req.id, req.acomp);
        else if (acao === 'admin_config') gravarConfig(req.config || {});
        else throw new Error('Ação desconhecida.');
        atualizarRanking();
      });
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

function comLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* -------------------------------------------------------- identidade */

function texto(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

function normalizar(v) {
  return texto(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** O avaliador é identificado por nome + empresa (sem diferenciar maiúsculas e acentos). */
function avaliador(req) {
  const nome = texto(req.nome).slice(0, 100);
  const empresa = texto(req.empresa).slice(0, 100);
  if (nome.length < 3) throw new Error('Informe seu nome completo.');
  if (empresa.length < 2) throw new Error('Informe a empresa ou organização que você representa.');
  conferirToken(req.tokenAval, 'EVAL_TOKEN', 'Token dos avaliadores inválido.', 'Token dos avaliadores ainda não definido. Use o menu Banca > Definir token dos avaliadores na planilha.');
  return { id: normalizar(nome) + '|' + normalizar(empresa), nome: nome, empresa: empresa };
}

function verificarToken(token) {
  conferirToken(token, 'ADMIN_TOKEN', 'Token de acesso inválido.', 'Token da coordenação ainda não definido. Use o menu Banca > Definir token da coordenação na planilha.');
}

/** Compara o token enviado com o guardado nas propriedades do script, com limite de tentativas erradas. */
function conferirToken(token, chave, msgErro, msgFalta) {
  const cache = CacheService.getScriptCache();
  const contador = 'falhas_' + chave;
  const falhas = Number(cache.get(contador) || 0);
  if (falhas >= 15) throw new Error('Muitas tentativas de token inválido. Aguarde 10 minutos.');
  const certo = PropertiesService.getScriptProperties().getProperty(chave);
  if (!certo) throw new Error(msgFalta);
  if (String(token || '').trim() !== certo) {
    cache.put(contador, String(falhas + 1), 600);
    throw new Error(msgErro);
  }
}

/* ------------------------------------------------------------ leitura */

function aba(nome) {
  const sh = SpreadsheetApp.getActive().getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada. Use o menu Banca > Configurar planilha.');
  return sh;
}

function linhas(nome) {
  const sh = aba(nome);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}

function lerStartups() {
  const sh = aba(ABA.startups);
  const out = [];
  linhas(ABA.startups).forEach((l, i) => {
    const nome = texto(l[1]);
    if (!nome) return;
    let id = texto(l[0]);
    if (!id) { id = novoIdStartup(); sh.getRange(i + 2, 1).setValue(id); }
    const ciclo = l[3] === '' || l[3] == null ? null : Number(l[3]);
    out.push({ id: id, nome: nome, descricao: texto(l[2]), acomp: isNaN(ciclo) ? null : ciclo });
  });
  return out;
}

function novoIdStartup() { return 'S' + Utilities.getUuid().slice(0, 6).toUpperCase(); }

function lerConfig() {
  const m = {};
  linhas(ABA.config).forEach(l => { m[texto(l[0])] = Number(l[1]); });
  const v = (k, d) => (m[k] === undefined || isNaN(m[k]) ? d : m[k]);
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

/** id = null devolve todas as avaliações; caso contrário, só as do avaliador, indexadas por startup. */
function lerAvaliacoes(id) {
  const todas = linhas(ABA.avaliacoes).filter(l => texto(l[1])).map(l => ({
    id: texto(l[1]), avaliador: texto(l[2]), empresa: texto(l[3]),
    sid: texto(l[4]), startup: texto(l[5]),
    s: [6, 7, 8, 9, 10].map(j => Number(l[j]) || 0),
    rec: recKey(l[12]), c: [13, 14, 15, 16, 17].map(j => texto(l[j])), obs: texto(l[18]),
    t: l[0] instanceof Date ? l[0].toISOString() : texto(l[0])
  }));
  if (id === null) return todas;
  const m = {};
  todas.filter(a => a.id === id).forEach(a => { m[a.sid] = { s: a.s, c: a.c, rec: a.rec, obs: a.obs, t: a.t }; });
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
  const nota = notaAvaliacao(s, lerConfig().pesos);
  const agora = new Date();
  const linha = [agora, av.id, seguro(av.nome, 100), seguro(av.empresa, 100), st.id, seguro(st.nome, 200)]
    .concat(s, [nota == null ? '' : round2(nota), REC[req.rec] || ''], c, [seguro(req.obs, 3000)]);

  comLock(() => {
    const sh = aba(ABA.avaliacoes);
    const n = sh.getLastRow();
    let alvo = -1;
    if (n >= 2) {
      const chaves = sh.getRange(2, 2, n - 1, 4).getValues();
      alvo = chaves.findIndex(k => texto(k[0]) === av.id && texto(k[3]) === st.id);
    }
    if (alvo >= 0) sh.getRange(alvo + 2, 1, 1, linha.length).setValues([linha]);
    else sh.appendRow(linha);
    SpreadsheetApp.flush();
    atualizarRanking();
  });
  return agora.toISOString();
}

function adicionarStartup(nome, descricao) {
  const n = texto(nome).slice(0, 80);
  if (!n) throw new Error('Informe o nome da startup.');
  if (lerStartups().some(s => normalizar(s.nome) === normalizar(n))) throw new Error('Já existe uma startup com esse nome.');
  aba(ABA.startups).appendRow([novoIdStartup(), seguro(n, 80), seguro(texto(descricao), 200), '']);
}

function linhaStartup(id) {
  const rows = linhas(ABA.startups);
  const i = rows.findIndex(l => texto(l[0]) === texto(id));
  if (i < 0) throw new Error('Startup não encontrada.');
  return i + 2;
}

function removerStartup(id) { aba(ABA.startups).deleteRow(linhaStartup(id)); }

function notaCiclo(id, acomp) {
  const v = acomp === '' || acomp == null ? '' : Number(acomp);
  if (v !== '' && (isNaN(v) || v < 0 || v > 10)) throw new Error('A nota do ciclo deve ficar entre 0 e 10.');
  aba(ABA.startups).getRange(linhaStartup(id), 4).setValue(v);
}

function gravarConfig(c) {
  const pesos = (c.pesos || []).map(Number);
  if (pesos.length !== N_CRIT || pesos.some(p => isNaN(p) || p < 0)) throw new Error('Pesos inválidos.');
  if (Math.round(pesos.reduce((a, b) => a + b, 0)) !== 100) throw new Error('Os pesos precisam somar 100%.');
  const lim = (x, a, b, nome) => { const n = Number(x); if (isNaN(n) || n < a || n > b) throw new Error(nome + ' deve ficar entre ' + a + ' e ' + b + '.'); return n; };
  const valores = {
    nota_corte: lim(c.limiar, 0, 10, 'A nota de corte'),
    media_minima_criterio: lim(c.minCrit, 1, 5, 'A média mínima por critério'),
    minimo_avaliacoes: Math.round(lim(c.quorum, 1, 50, 'O mínimo de avaliações')),
    peso_ciclo: lim(c.pesoAcomp, 0, 100, 'O peso do ciclo')
  };
  pesos.forEach((p, i) => { valores['peso_c' + (i + 1)] = p; });
  const sh = aba(ABA.config);
  const rows = linhas(ABA.config);
  Object.keys(valores).forEach(k => {
    const i = rows.findIndex(l => texto(l[0]) === k);
    if (i >= 0) sh.getRange(i + 2, 2).setValue(valores[k]);
    else { const d = CONFIG_CHAVES.find(x => x[0] === k); sh.appendRow([k, valores[k], d ? d[2] : '']); }
  });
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
    if (k >= cfg.quorum) {
      const minimo = Math.min.apply(null, medias);
      if (final >= cfg.limiar && minimo >= cfg.minCrit) situacao = 'Elegível para indicação';
      else situacao = final < cfg.limiar ? 'Abaixo da nota de corte' : 'Critério abaixo do mínimo';
    }
    return { startup: st, k: k, banca: banca, desvio: desvio, medias: medias, ciclo: ciclo,
      final: final, recs: recs, situacao: situacao, divergencia: desvio > 1.5 };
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
    .addItem('Configurar planilha (primeira vez)', 'configurar')
    .addItem('Definir token da coordenação', 'definirToken')
    .addItem('Definir token dos avaliadores', 'definirTokenAvaliadores')
    .addSeparator()
    .addItem('Atualizar ranking', 'atualizarRanking')
    .addToUi();
}

function pedirToken(chave, titulo, texto) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt(titulo, texto + ' Mínimo de 8 caracteres. Ele fica guardado nas propriedades do script, fora da planilha.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return false;
  const t = String(r.getResponseText() || '').trim();
  if (t.length < 8) { ui.alert('O token precisa ter pelo menos 8 caracteres. Nada foi alterado.'); return false; }
  PropertiesService.getScriptProperties().setProperty(chave, t);
  ui.alert(titulo + ' salvo.');
  return true;
}

function definirToken() {
  return pedirToken('ADMIN_TOKEN', 'Token da coordenação', 'Digite o token que a coordenação vai usar para entrar no site.');
}

function definirTokenAvaliadores() {
  return pedirToken('EVAL_TOKEN', 'Token dos avaliadores', 'Digite o token que os avaliadores vão usar para entrar no site.');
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
  criarAba(ss, ABA.startups, ['ID', 'Nome', 'Descrição', 'Nota do ciclo (0-10, opcional)']);
  criarAba(ss, ABA.avaliacoes, CAB_AVAL);
  criarAba(ss, ABA.ranking, ['Posição', 'Startup', 'Nota final']);
  const cf = criarAba(ss, ABA.config, ['Chave', 'Valor', 'Descrição']);
  if (cf.getLastRow() < 2) cf.getRange(2, 1, CONFIG_CHAVES.length, 3).setValues(CONFIG_CHAVES);
  ['Página1', 'Sheet1', 'Planilha1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  let temUi = true;
  try { SpreadsheetApp.getUi(); } catch (e) { temUi = false; }
  if (!temUi) { Logger.log('Planilha configurada. Abra a planilha e use Banca > Definir token da coordenação e Banca > Definir token dos avaliadores.'); return; }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_TOKEN')) definirToken();
  if (!props.getProperty('EVAL_TOKEN')) definirTokenAvaliadores();
  SpreadsheetApp.getUi().alert('Planilha configurada. Agora publique o script como App da Web (Implantar > Nova implantação).');
}
