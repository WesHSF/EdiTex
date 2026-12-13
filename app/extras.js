'use strict';
/* Editor LaTeX — recursos extras: atalhos de digitação, colar imagem e tabela,
   quadro de desenho, Word, Overleaf, pasta dos projetos, substituir no projeto e encerrar.
   Usa as funções e variáveis globais de editor.js. */

/* ================================================================ atalhos de digitação */

const ATALHOS_PADRAO = String.raw`# Formato: modo gatilho expansão
# modo: f = dentro de fórmulas, t = fora delas, s = sempre
# • = posição do cursor (Tab vai para o próximo); ↵ = quebra de linha

# Fora das fórmulas
t mk $•$
t dm \[↵  •↵\]
t ali \begin{align*}↵  • &= •↵\end{align*}
t enu \begin{enumerate}↵  \item •↵\end{enumerate}
t itm \begin{itemize}↵  \item •↵\end{itemize}

# Frações, potências e índices
f ff \frac{•}{•}
f sq \sqrt{•}
f sr ^2
f cb ^3
f td ^{•}
f __ _{•}
f inv ^{-1}

# Conjuntos numéricos
f RR \mathbb{R}
f NN \mathbb{N}
f ZZ \mathbb{Z}
f QQ \mathbb{Q}
f CC \mathbb{C}

# Relações, setas e operadores
f -> \to
f !> \mapsto
f => \implies
f iff \iff
f <= \leq
f >= \geq
f != \neq
f ~~ \approx
f oo \infty
f xx \times
f ** \cdot
f ... \ldots
f AA \forall
f EE \exists
f inn \in
f notin \notin
f cc \subseteq
f nn \cap
f UU \cup

# Cálculo
f sum \sum_{•}^{•}
f prod \prod_{•}^{•}
f int \int_{•}^{•} • \, d•
f lim \lim_{• \to •}
f dd \frac{d•}{d•}
f pp \frac{\partial •}{\partial •}

# Acentos, delimitadores e estilos
f vv \vec{•}
f bar \overline{•}
f hat \hat{•}
f lr( \left( • \right)
f lr[ \left[ • \right]
f lr| \left| • \right|
f lr{ \left\{ • \right\}
f norm \| • \|
f tt \text{•}
f bf \mathbf{•}
f cal \mathcal{•}
f mat \begin{pmatrix}↵  • & • \\↵  • & •↵\end{pmatrix}
f cas \begin{cases}↵  • & \text{se } • \\↵  • & \text{se } •↵\end{cases}

# Letras gregas: @ + letra
f @a \alpha
f @b \beta
f @g \gamma
f @d \delta
f @e \varepsilon
f @z \zeta
f @h \eta
f @t \theta
f @k \kappa
f @l \lambda
f @m \mu
f @n \nu
f @x \xi
f @p \pi
f @r \rho
f @s \sigma
f @u \tau
f @f \varphi
f @c \chi
f @y \psi
f @o \omega
f @G \Gamma
f @D \Delta
f @T \Theta
f @L \Lambda
f @S \Sigma
f @F \Phi
f @Y \Psi
f @O \Omega`;

function lerAtalhos(texto) {
  const lista = [];
  const erros = [];
  texto.split('\n').forEach((linha, i) => {
    const l = linha.trim();
    if (!l || l.startsWith('#')) return;
    const m = l.match(/^([fts])\s+(\S+)\s+(.+)$/);
    if (!m) { erros.push('Linha ' + (i + 1) + ': use "modo gatilho expansão", por exemplo "f ff \\frac{•}{•}".'); return; }
    lista.push({ modo: m[1], gatilho: m[2], expansao: m[3].replace(/↵/g, '\n') });
  });
  lista.sort((a, b) => b.gatilho.length - a.gatilho.length);
  return { lista, erros };
}

pref.atalhos = memoria.ler('atalhos', true);
let atalhosDigitacao = lerAtalhos(memoria.ler('atalhosTexto', ATALHOS_PADRAO)).lista;
let paradas = [];       // bookmarks das próximas posições do Tab
let faixaAtalho = null; // { ini, fim } bookmarks da expansão atual

function limparParadas() {
  for (const b of paradas) b.clear();
  paradas = [];
  if (faixaAtalho) { faixaAtalho.ini.clear(); faixaAtalho = null; }
}

// Insere um modelo com "•" e cria as paradas de Tab. A última parada fica no fim do trecho.
function inserirModelo(de, ate, modelo) {
  const recuo = cm.getLine(de.line).match(/^\s*/)[0];
  const partes = modelo.replace(/\n/g, '\n' + recuo).split('•');
  let texto = '';
  const offsets = [];
  partes.forEach((p, i) => { texto += p; if (i < partes.length - 1) offsets.push(texto.length); });
  // atalho dentro de outro atalho: as paradas novas vêm antes das que já existiam
  const anteriores = paradas.filter((b) => b.find());
  paradas = [];
  cm.replaceRange(texto, de, ate, '+atalho');
  const base = cm.indexFromPos(de);
  const fim = texto.length;
  if (!offsets.length) {
    cm.setCursor(cm.posFromIndex(base + fim));
    paradas = anteriores;
    return;
  }
  cm.setCursor(cm.posFromIndex(base + offsets[0]));
  const resto = offsets.slice(1);
  if (resto[resto.length - 1] !== fim) resto.push(fim);
  paradas = resto.map((o) => cm.setBookmark(cm.posFromIndex(base + o))).concat(anteriores);
  if (!paradas.length) return;
  if (!faixaAtalho) faixaAtalho = { ini: cm.setBookmark(cm.posFromIndex(base), { insertLeft: true }) };
}

function proximaParada() {
  while (paradas.length) {
    const b = paradas.shift();
    const p = b.find();
    b.clear();
    if (p) {
      cm.setCursor(p);
      if (!paradas.length) limparParadas();
      return true;
    }
  }
  limparParadas();
  return false;
}

function verificarAtalho(ed) {
  if (!pref.atalhos || !podeEditar() || ed.somethingSelected() || ed.getSelections().length > 1) return false;
  if (!/\.(tex|sty|cls|tikz)$/.test(atual)) return false;
  const pos = ed.getCursor();
  const linha = ed.getLine(pos.line);
  const antes = linha.slice(0, pos.ch);
  if (/(^|[^\\])%/.test(antes)) return false;     // dentro de comentário
  let emFormula = null;
  for (const a of atalhosDigitacao) {
    if (!antes.endsWith(a.gatilho)) continue;
    const ini = pos.ch - a.gatilho.length;
    if (/^[A-Za-z]/.test(a.gatilho) && ini > 0 && /[A-Za-z\\@]/.test(antes[ini - 1])) continue;
    if (a.modo !== 's') {
      if (emFormula === null) emFormula = estaEmFormula();
      if ((a.modo === 'f') !== emFormula) continue;
    }
    let ate = pos;
    const fecha = { '(': ')', '[': ']', '{': '}' }[a.gatilho.slice(-1)];
    if (fecha && linha[pos.ch] === fecha) ate = CodeMirror.Pos(pos.line, pos.ch + 1);   // par aberto pelo fechamento automático
    if (ed.state.completionActive) ed.state.completionActive.close();
    inserirModelo(CodeMirror.Pos(pos.line, ini), ate, a.expansao);
    return true;
  }
  return false;
}

cm.on('inputRead', (ed, mudanca) => { if (mudanca.origin === '+input') verificarAtalho(ed); });
cm.on('keyHandled', (ed, nome) => { if (/^'[([{$]'$/.test(nome)) verificarAtalho(ed); });
cm.on('swapDoc', limparParadas);
cm.on('cursorActivity', () => {
  if (!paradas.length || !faixaAtalho) return;
  const ini = faixaAtalho.ini.find();
  const fim = paradas[paradas.length - 1].find();
  const c = cm.getCursor();
  if (!ini || !fim || CodeMirror.cmpPos(c, ini) < 0 || CodeMirror.cmpPos(c, fim) > 0) limparParadas();
});

(function ampliarTeclas() {
  const teclas = { ...cm.getOption('extraKeys') };
  const tab = teclas.Tab;
  const esc = teclas.Esc;
  teclas.Tab = (c) => (proximaParada() ? undefined : tab(c));
  teclas.Esc = (c) => { limparParadas(); return esc(c); };
  cm.setOption('extraKeys', teclas);
})();

function abrirEditorAtalhos() {
  $('atalhosTexto').value = memoria.ler('atalhosTexto', ATALHOS_PADRAO);
  $('atalhosErro').hidden = true;
  $('dlgAtalhosDigitacao').showModal();
}
$('atalhosPadrao').onclick = () => { $('atalhosTexto').value = ATALHOS_PADRAO; };
$('atalhosCancelar').onclick = () => $('dlgAtalhosDigitacao').close();
$('atalhosSalvar').onclick = () => {
  const texto = $('atalhosTexto').value;
  const r = lerAtalhos(texto);
  if (r.erros.length) {
    $('atalhosErro').textContent = r.erros.slice(0, 3).join(' ');
    $('atalhosErro').hidden = false;
    return;
  }
  memoria.gravar('atalhosTexto', texto);
  atalhosDigitacao = r.lista;
  $('dlgAtalhosDigitacao').close();
  estado(r.lista.length + ' atalhos de digitação salvos.', 'ok');
};

/* ================================================================ colar e soltar imagens e tabelas */

const agora = () => {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
};
function pastaFiguras() {
  for (const p of ['figuras', 'imagens', 'figures', 'img', 'images']) if (pastas.includes(p)) return p;
  return 'figuras';
}
function caminhoParaLatex(caminho) {
  // \includegraphics é relativo à pasta do arquivo principal
  const base = pastaDe(config.principal || '');
  if (base && caminho.startsWith(base + '/')) return caminho.slice(base.length + 1);
  if (!base) return caminho;
  return '../'.repeat(base.split('/').length) + caminho;
}
const lerBase64 = (blob) => new Promise((ok, erro) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result).split(',')[1] || '');
  leitor.onerror = () => erro(new Error('Não foi possível ler a imagem.'));
  leitor.readAsDataURL(blob);
});

async function inserirImagem(blob, prefixo, largura) {
  if (!projeto || !podeEditar()) throw new Error('Abra um arquivo .tex para inserir a imagem.');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'application/pdf': 'pdf' }[blob.type] || 'png';
  const nomeOriginal = blob.name && !/^image\.(png|jpe?g)$/i.test(blob.name) ? blob.name.replace(/\s+/g, '-') : null;
  const caminho = juntar(pastaFiguras(), nomeOriginal || prefixo + '-' + agora() + '.' + ext);
  const pos = cm.getCursor();       // guarda a posição antes do envio
  const marcador = cm.setBookmark(pos);
  estado('Salvando a imagem…', 'trabalhando');
  try {
    await api('enviar', { corpo: { projeto, caminho, base64: await lerBase64(blob) } });
  } catch (e) {
    marcador.clear();
    throw e;
  }
  await carregarArvore();
  const onde = marcador.find() || cm.getCursor();
  marcador.clear();
  cm.setCursor(onde);
  const arquivo = caminhoParaLatex(caminho).replace(/\.(png|jpe?g|pdf)$/i, '');
  const w = largura ? Math.max(0.2, Math.min(1, largura)).toFixed(2).replace(/0$/, '') : '0.7';
  const linhaVazia = !cm.getLine(onde.line).trim();
  const comando = '\\includegraphics[width=' + w + '\\linewidth]{' + arquivo + '}';
  if (linhaVazia && !/\bframe\b|minipage|center/.test(ambienteAtual())) {
    inserir('\\begin{figure}[htb]\n  \\centering\n  ' + comando + '\n  \\caption{' + CURSOR + '}\n  \\label{fig:' + nomeBase(arquivo) + '}\n\\end{figure}');
  } else {
    inserir(comando + CURSOR);
  }
  avisarGraphicx();
  estado('Imagem salva em ' + caminho + '.', 'ok');
}
function ambienteAtual() {
  const pos = cm.getCursor();
  const antes = cm.getRange(CodeMirror.Pos(Math.max(0, pos.line - 200), 0), pos);
  const pilha = [];
  antes.replace(/\\(begin|end)\{([^}]+)\}/g, (_, t, n) => { if (t === 'begin') pilha.push(n); else pilha.pop(); });
  return pilha.join(' ');
}
async function avisarGraphicx() {
  try {
    if (!config.principal) return;
    const texto = docs.has(config.principal) ? docs.get(config.principal).doc.getValue()
      : (await api('arquivo', { params: { projeto, caminho: config.principal } })).conteudo;
    const preambulo = texto.split('\\begin{document}')[0];
    if (!/graphicx|\{(beamer|abntex2|memoir)\}|\{standalone\}/.test(preambulo)) {
      estado('Imagem inserida. Acrescente \\usepackage{graphicx} no preâmbulo de ' + config.principal + '.', 'erro');
    }
  } catch (e) { /* só um aviso */ }
}

// TSV do Excel/Google Planilhas, com células entre aspas que podem ter quebras de linha
function lerTsv(texto) {
  const linhas = [];
  let linha = [];
  let celula = '';
  let i = 0;
  let aspas = false;
  texto = texto.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  while (i < texto.length) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { celula += '"'; i += 2; continue; }
      if (c === '"') { aspas = false; i++; continue; }
      celula += c; i++; continue;
    }
    if (c === '"' && celula === '') { aspas = true; i++; continue; }
    if (c === '\t') { linha.push(celula); celula = ''; i++; continue; }
    if (c === '\n') { linha.push(celula); linhas.push(linha); linha = []; celula = ''; i++; continue; }
    celula += c; i++;
  }
  linha.push(celula);
  linhas.push(linha);
  return linhas;
}
const escaparLatex = (t) => t.trim()
  .replace(/\\/g, '\u0000').replace(/([&%$#_{}])/g, '\\$1').replace(/~/g, '\\textasciitilde{}')
  .replace(/\^/g, '\\textasciicircum{}').replace(/\u0000/g, '\\textbackslash{}').replace(/\s*\n\s*/g, ' ');
const ehNumero = (t) => /^[-+−]?(R\$\s?)?[\d.,\s]+%?$/.test(t.trim()) && /\d/.test(t);

function pareceTabela(texto, html) {
  if (!texto.includes('\t')) return null;
  const linhas = lerTsv(texto);
  const colunas = Math.max(...linhas.map((l) => l.length));
  if (colunas < 2) return null;
  const veioDePlanilha = /<table|urn:schemas-microsoft-com:office|google-sheets-html-origin/i.test(html || '');
  const regular = linhas.length >= 2 && linhas.every((l) => l.length === colunas);
  return veioDePlanilha || regular ? linhas : null;
}
function dentroDeTabular() {
  return /\btabular\*?\b|\btabularx\b|\blongtable\b|\barray\b/.test(ambienteAtual());
}
function colarTabela(linhas) {
  const colunas = Math.max(...linhas.map((l) => l.length));
  const cel = linhas.map((l) => Array.from({ length: colunas }, (_, j) => escaparLatex(l[j] || '')));
  const linhaTex = (l) => l.join(' & ') + ' \\\\';
  if (dentroDeTabular()) {
    inserir(cel.map(linhaTex).join('\n') + CURSOR);
  } else {
    const corpo = cel.slice(1);
    const alinhar = Array.from({ length: colunas }, (_, j) => corpo.length && corpo.every((l) => !l[j] || ehNumero(l[j])) ? 'r' : 'l').join('');
    const partes = ['\\begin{table}[htb]', '  \\centering', '  \\caption{' + CURSOR + '}', '  \\label{tab:}',
      '  \\begin{tabular}{' + alinhar + '}', '    \\hline', '    ' + linhaTex(cel[0]), '    \\hline',
      ...corpo.map((l) => '    ' + linhaTex(l)), '    \\hline', '  \\end{tabular}', '\\end{table}'];
    inserir(partes.join('\n'));
  }
  estado('Tabela colada (' + linhas.length + ' × ' + colunas + '). Ctrl+Z desfaz; Ctrl+Shift+V cola como texto comum.', 'ok');
}

let colarComoTexto = false;
cm.getWrapperElement().addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'V' || e.key === 'v')) {
    colarComoTexto = true;
    setTimeout(() => { colarComoTexto = false; }, 400);
  }
}, true);

cm.on('paste', (ed, e) => {
  if (colarComoTexto || !podeEditar() || !e.clipboardData) return;
  const dados = e.clipboardData;
  const imagens = [...dados.items].filter((it) => it.kind === 'file' && /^image\/(png|jpe?g)$/.test(it.type)).map((it) => it.getAsFile());
  const texto = dados.getData('text/plain');
  if (imagens.length && !texto) {
    e.preventDefault();
    (async () => { for (const img of imagens) await inserirImagem(img, 'colada'); })().catch(falhou);
    return;
  }
  if (!/\.(tex|tikz)$/.test(atual)) return;
  const tabela = pareceTabela(texto, dados.getData('text/html'));
  if (tabela) {
    e.preventDefault();
    colarTabela(tabela);
  }
});

cm.on('drop', (ed, e) => {
  const arquivos = [...(e.dataTransfer && e.dataTransfer.files || [])].filter((f) => /^image\/(png|jpe?g)$|^application\/pdf$/.test(f.type));
  if (!arquivos.length || !podeEditar()) return;
  e.preventDefault();
  ed.setCursor(ed.coordsChar({ left: e.clientX, top: e.clientY }, 'window'));
  (async () => { for (const f of arquivos) await inserirImagem(f, 'imagem'); })().catch(falhou);
});

/* ================================================================ quadro de desenho */

const quadro = {
  tracos: [], desfeitos: [], atual: null, ferramenta: 'caneta', cor: '#1b1f24', espessura: 2.8,
  fundo: memoria.ler('quadroFundo', 'quadriculado'), soCaneta: memoria.ler('quadroSoCaneta', false), penVisto: false
};
const tela = $('quadroCanvas');
const ctx = tela.getContext('2d');

function redimensionarQuadro() {
  const r = tela.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  tela.width = Math.max(1, Math.round(r.width * dpr));
  tela.height = Math.max(1, Math.round(r.height * dpr));
  desenharQuadro();
}
function desenharFundo(c, largura, altura, x0 = 0, y0 = 0) {
  const passo = 28;
  c.save();
  if (quadro.fundo === 'pautado') {
    c.strokeStyle = 'rgba(60, 100, 170, .22)';
    c.lineWidth = 1;
    for (let y = Math.ceil(y0 / passo) * passo + passo; y < y0 + altura; y += passo) {
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + largura, y); c.stroke();
    }
  } else if (quadro.fundo === 'quadriculado') {
    c.strokeStyle = 'rgba(60, 100, 170, .14)';
    c.lineWidth = 1;
    for (let x = Math.ceil(x0 / passo) * passo; x < x0 + largura; x += passo) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + altura); c.stroke(); }
    for (let y = Math.ceil(y0 / passo) * passo; y < y0 + altura; y += passo) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + largura, y); c.stroke(); }
  } else if (quadro.fundo === 'pontilhado') {
    c.fillStyle = 'rgba(60, 80, 110, .35)';
    for (let x = Math.ceil(x0 / passo) * passo; x < x0 + largura; x += passo) {
      for (let y = Math.ceil(y0 / passo) * passo; y < y0 + altura; y += passo) { c.beginPath(); c.arc(x, y, 1.2, 0, 7); c.fill(); }
    }
  }
  c.restore();
}
function desenharTraco(c, t) {
  const p = t.pontos;
  if (!p.length) return;
  c.fillStyle = t.cor;
  c.strokeStyle = t.cor;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const largura = (pt) => t.espessura * (t.caneta ? 0.35 + pt.p * 1.3 : 1);
  if (p.length === 1) { c.beginPath(); c.arc(p[0].x, p[0].y, largura(p[0]) / 2, 0, 7); c.fill(); return; }
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const m1 = i > 1 ? { x: (p[i - 2].x + a.x) / 2, y: (p[i - 2].y + a.y) / 2 } : a;
    const m2 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    c.lineWidth = largura(a);
    c.beginPath();
    c.moveTo(m1.x, m1.y);
    c.quadraticCurveTo(a.x, a.y, m2.x, m2.y);
    if (i === p.length - 1) c.lineTo(b.x, b.y);
    c.stroke();
  }
}
function desenharQuadro() {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tela.width, tela.height);
  desenharFundo(ctx, tela.width / dpr, tela.height / dpr);
  for (const t of quadro.tracos) desenharTraco(ctx, t);
  if (quadro.atual) desenharTraco(ctx, quadro.atual);
  $('quadroDesfazer').disabled = !quadro.tracos.length;
  $('quadroRefazer').disabled = !quadro.desfeitos.length;
  $('quadroInserir').disabled = !quadro.tracos.length;
  $('quadroConverter').disabled = !quadro.tracos.length;
}
function pontoDo(e) {
  const r = tela.getBoundingClientRect();
  const p = e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;
  return { x: e.clientX - r.left, y: e.clientY - r.top, p };
}
function apagarEm(pt) {
  const raio = 8;
  const antes = quadro.tracos.length;
  const restantes = quadro.tracos.filter((t) => !t.pontos.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < raio + t.espessura));
  if (restantes.length !== antes) {
    quadro.desfeitos.push({ apagados: quadro.tracos.filter((t) => !restantes.includes(t)) });
    quadro.tracos = restantes;
    desenharQuadro();
  }
}
tela.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'pen') quadro.penVisto = true;
  if (quadro.soCaneta && e.pointerType !== 'pen') return;
  if (e.button > 0 && e.pointerType === 'mouse') return;
  tela.setPointerCapture(e.pointerId);
  const borracha = quadro.ferramenta === 'borracha' || e.button === 5 || (e.buttons & 32);
  if (borracha) { quadro.apagando = true; apagarEm(pontoDo(e)); return; }
  quadro.atual = { cor: quadro.cor, espessura: quadro.espessura, caneta: e.pointerType === 'pen', pontos: [pontoDo(e)] };
  desenharQuadro();
});
tela.addEventListener('pointermove', (e) => {
  if (quadro.apagando) { apagarEm(pontoDo(e)); return; }
  if (!quadro.atual) return;
  const eventos = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of eventos.length ? eventos : [e]) quadro.atual.pontos.push(pontoDo(ev));
  desenharQuadro();
});
const terminarTraco = () => {
  quadro.apagando = false;
  if (!quadro.atual) return;
  quadro.tracos.push(quadro.atual);
  quadro.desfeitos = [];
  quadro.atual = null;
  desenharQuadro();
};
tela.addEventListener('pointerup', terminarTraco);
tela.addEventListener('pointercancel', terminarTraco);

function desfazerQuadro() {
  const t = quadro.tracos.pop();
  if (t) { quadro.desfeitos.push({ traco: t }); desenharQuadro(); }
}
function refazerQuadro() {
  const d = quadro.desfeitos.pop();
  if (!d) return;
  if (d.traco) quadro.tracos.push(d.traco);
  if (d.apagados) quadro.tracos = quadro.tracos.filter((t) => !d.apagados.includes(t));
  desenharQuadro();
}
$('quadroDesfazer').onclick = desfazerQuadro;
$('quadroRefazer').onclick = refazerQuadro;
$('quadroLimpar').onclick = () => {
  if (!quadro.tracos.length) return;
  quadro.desfeitos.push({ apagados: quadro.tracos });
  quadro.tracos = [];
  desenharQuadro();
};
for (const b of document.querySelectorAll('[data-ferramenta]')) {
  b.onclick = () => escolherFerramenta(b.dataset.ferramenta);
}
function escolherFerramenta(f) {
  quadro.ferramenta = f;
  for (const x of document.querySelectorAll('[data-ferramenta]')) x.classList.toggle('ativo', x.dataset.ferramenta === f);
  tela.classList.toggle('apagando', f === 'borracha');
}
for (const b of document.querySelectorAll('.quadro .cor')) {
  b.style.setProperty('--c', b.dataset.cor);
  b.onclick = () => {
    quadro.cor = b.dataset.cor;
    for (const x of document.querySelectorAll('.quadro .cor')) x.classList.toggle('ativo', x === b);
    escolherFerramenta('caneta');
  };
}
for (const b of document.querySelectorAll('[data-espessura]')) {
  b.onclick = () => {
    quadro.espessura = +b.dataset.espessura;
    for (const x of document.querySelectorAll('[data-espessura]')) x.classList.toggle('ativo', x === b);
  };
}
$('quadroFundo').onchange = (e) => { quadro.fundo = e.target.value; memoria.gravar('quadroFundo', quadro.fundo); desenharQuadro(); };
$('quadroSoCaneta').onchange = (e) => { quadro.soCaneta = e.target.checked; memoria.gravar('quadroSoCaneta', quadro.soCaneta); };
$('dlgQuadro').addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? refazerQuadro() : desfazerQuadro(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); refazerQuadro(); }
  else if (!e.ctrlKey && !e.altKey && e.target.tagName !== 'SELECT' && e.target.tagName !== 'INPUT') {
    if (e.key === 'p' || e.key === 'P') escolherFerramenta('caneta');
    if (e.key === 'e' || e.key === 'E') escolherFerramenta('borracha');
  }
});
new ResizeObserver(() => { if ($('dlgQuadro').open) redimensionarQuadro(); }).observe(tela);

function abrirQuadro() {
  if (!podeEditar()) return estado('Abra um arquivo .tex para inserir o desenho.', 'erro');
  quadro.tracos = [];
  quadro.desfeitos = [];
  quadro.atual = null;
  $('quadroFundo').value = quadro.fundo;
  $('quadroSoCaneta').checked = quadro.soCaneta;
  escolherFerramenta('caneta');
  $('dlgQuadro').showModal();
  requestAnimationFrame(redimensionarQuadro);
}
$('quadroCancelar').onclick = async () => {
  if (quadro.tracos.length && !(await confirmar('Descartar desenho', 'O desenho ainda não foi inserido no documento. Descartar?', 'Descartar'))) return;
  $('dlgQuadro').close();
};
$('dlgQuadro').addEventListener('cancel', (e) => { if (quadro.tracos.length) { e.preventDefault(); $('quadroCancelar').click(); } });

function exportarDesenho() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of quadro.tracos) for (const p of t.pontos) {
    const m = t.espessura * 1.2;
    minX = Math.min(minX, p.x - m); minY = Math.min(minY, p.y - m);
    maxX = Math.max(maxX, p.x + m); maxY = Math.max(maxY, p.y + m);
  }
  const margem = 12;
  minX -= margem; minY -= margem; maxX += margem; maxY += margem;
  const escala = 3;   // resolução boa para impressão
  const w = Math.ceil(maxX - minX);
  const h = Math.ceil(maxY - minY);
  const c = document.createElement('canvas');
  c.width = w * escala;
  c.height = h * escala;
  const g = c.getContext('2d');
  g.setTransform(escala, 0, 0, escala, -minX * escala, -minY * escala);
  if ($('quadroComFundo').checked) {
    g.fillStyle = '#ffffff';
    g.fillRect(minX, minY, w, h);
    desenharFundo(g, w, h, minX, minY);
  }
  for (const t of quadro.tracos) desenharTraco(g, t);
  const larguraTela = tela.getBoundingClientRect().width;
  return new Promise((ok) => c.toBlob((blob) => ok({ blob, largura: w / larguraTela * 1.6 }), 'image/png'));
}
$('quadroInserir').onclick = async () => {
  if (!quadro.tracos.length) return;
  const { blob, largura } = await exportarDesenho();
  quadro.tracos = [];
  $('dlgQuadro').close();
  try { await inserirImagem(blob, 'desenho', largura); } catch (e) { falhou(e); }
};

/* ================================================================ Word e Overleaf */

async function exportarWord() {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  await salvar(false);
  estado('Convertendo para Word…', 'trabalhando');
  let r;
  try {
    r = await api('docx', { corpo: { projeto } });
  } catch (e) {
    if (/pandoc\.org/.test(e.message)) {
      estado('O Pandoc não está instalado.', 'erro');
      const ok = await formulario('Instalar o Pandoc', [], 'Abrir o site do Pandoc',
        ['Para exportar para Word, o editor usa o Pandoc, um programa gratuito. Instale a versão para Windows (o arquivo .msi) e tente de novo; não é preciso fechar o editor.']);
      if (ok) window.open('https://pandoc.org/installing.html', '_blank', 'noopener');
      return;
    }
    throw e;
  }
  await carregarArvore();
  const a = el('a', { href: urlVer(r.arquivo), download: projeto + '.docx' });
  document.body.append(a);
  a.click();
  a.remove();
  estado('Word gerado: ' + r.arquivo + (r.modelo ? ', com a formatação de ' + r.modelo : '') +
    (r.avisos.length ? '. O Pandoc avisou: ' + r.avisos[0] : '. Confira a formatação no Word.'), r.avisos.length ? 'erro' : 'ok');
}

async function abrirNoOverleaf() {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  await salvar(false);
  estado('Preparando o projeto para o Overleaf…', 'trabalhando');
  const zip = await api('zip', { params: { projeto, raiz: '0' }, bruto: true });
  if (zip.size > 45e6) throw new Error('O projeto passa de 45 MB, acima do que o Overleaf aceita por este caminho. Use Baixar projeto (.zip) e envie pelo Overleaf.');
  const dataUrl = await new Promise((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).replace(/^data:[^;]*;/, 'data:application/zip;'));
    leitor.onerror = () => erro(new Error('Não foi possível preparar o arquivo.'));
    leitor.readAsDataURL(zip);
  });
  const form = el('form', { method: 'POST', action: 'https://www.overleaf.com/docs', target: '_blank', hidden: true });
  const campo = (nome, valor) => { const i = el('input', { type: 'hidden', name: nome }); i.value = valor; form.append(i); };
  campo('snip_uri', dataUrl);
  campo('snip_name', projeto + '.zip');
  if (['pdflatex', 'xelatex', 'lualatex'].includes(config.motor)) campo('engine', config.motor);
  if (config.principal) campo('main_document', config.principal);
  document.body.append(form);
  form.submit();
  form.remove();
  estado('Projeto enviado ao Overleaf numa nova aba. Entre na sua conta lá, se for pedido.', 'ok');
}

const abrirOriginal = abrir;
// eslint-disable-next-line no-global-assign
abrir = async (caminho, linha) => {
  if (extensao(caminho) === 'docx') {
    const a = el('a', { href: urlVer(caminho), download: nomeBase(caminho) });
    document.body.append(a); a.click(); a.remove();
    return;
  }
  return abrirOriginal(caminho, linha);
};

/* ================================================================ substituir no projeto */

const buscarOriginal = buscarNoProjeto;
// eslint-disable-next-line no-global-assign
buscarNoProjeto = async () => {
  await buscarOriginal();
  const n = $('buscaResultados').querySelectorAll('li:not(.grupo)').length;
  $('btnSubstituirTudo').disabled = !$('buscaTermo').value || !n;
};
$('buscaTermo').oninput = atrasar(buscarNoProjeto, 300);
$('buscaMaiusculas').onchange = buscarNoProjeto;
$('buscaRegex').onchange = () => {
  $('substTermo').placeholder = $('buscaRegex').checked ? 'Substituir por (\\1, \\2… para os grupos)' : 'Substituir por';
  buscarNoProjeto();
};
$('substTermo').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnSubstituirTudo').click(); });

$('btnSubstituirTudo').onclick = async () => {
  const termo = $('buscaTermo').value;
  if (!termo || !projeto) return;
  const por = $('substTermo').value;
  const resumo = $('buscaResumo').textContent.replace(/\.$/, '');
  const ok = await confirmar('Substituir no projeto',
    'Trocar "' + termo + '" por "' + por + '" (' + resumo + ')? O texto anterior de cada arquivo fica guardado no histórico.', 'Substituir tudo');
  if (!ok) return;
  try {
    await salvar(false);
    const r = await api('substituir', { corpo: { projeto, termo, por, maiusculas: $('buscaMaiusculas').checked, regex: $('buscaRegex').checked } });
    for (const a of r.arquivos) {
      const d = docs.get(a.caminho);
      if (!d) continue;
      const { conteudo } = await api('arquivo', { params: { projeto, caminho: a.caminho } });
      const cursor = a.caminho === atual ? cm.getCursor() : null;
      d.doc.setValue(conteudo);   // Ctrl+Z neste arquivo desfaz a troca
      d.salvo = d.doc.changeGeneration();
      if (cursor) cm.setCursor(cursor);
    }
    desenharAbas();
    atualizarIndice();
    estado(r.total + (r.total === 1 ? ' ocorrência trocada' : ' ocorrências trocadas') + ' em ' + r.arquivos.length + (r.arquivos.length === 1 ? ' arquivo.' : ' arquivos.'), 'ok');
    buscarNoProjeto();
  } catch (e) { falhou(e); }
};

/* ================================================================ pasta dos projetos */

async function carregarPastaProjetos() {
  try {
    const r = await api('pasta-projetos');
    $('cfgPastaAtual').textContent = 'Agora: ' + r.atual;
    $('cfgPasta').value = '';
    $('cfgPastaPadrao').hidden = r.atual === r.padrao;
    $('cfgPastaPadrao').dataset.caminho = r.padrao;
    $('cfgSugestoes').replaceChildren(...r.sugestoes.map((s) => el('button', { type: 'button', title: s.caminho,
      onclick: () => { $('cfgPasta').value = s.caminho; } }, 'Usar o ' + s.nome)));
  } catch (e) { $('cfgPastaAtual').textContent = e.message; }
}
async function usarPasta(caminho) {
  if (!caminho) return estado('Digite ou escolha a pasta.', 'erro');
  await salvar(false);
  const r = await api('pasta-projetos', { corpo: { caminho, copiar: $('cfgCopiar').checked } });
  await carregarPastaProjetos();
  const { projetos } = await listarInicio();
  projeto = '';
  if (projetos.length) await abrirProjeto(projetos.includes(memoria.ler('projeto', '')) ? memoria.ler('projeto', '') : projetos[0]);
  else limparTudo();
  estado('Projetos agora em ' + r.atual + (r.copiados ? ' (' + r.copiados + ' copiados; os originais continuam na pasta anterior).' : '.'), 'ok');
}
$('cfgUsarPasta').onclick = () => usarPasta($('cfgPasta').value.trim()).catch(falhou);
$('cfgPastaPadrao').onclick = () => usarPasta($('cfgPastaPadrao').dataset.caminho).catch(falhou);
$('cfgEscolherPasta').onclick = async () => {
  try {
    estado('Escolha a pasta na janela que abriu (ela pode estar atrás do navegador).', 'trabalhando');
    const r = await api('escolher-pasta', { corpo: {} });
    if (r.caminho) $('cfgPasta').value = r.caminho;
    estado(r.caminho ? 'Pasta escolhida. Clique em "Usar esta pasta".' : 'Nenhuma pasta escolhida.');
  } catch (e) { falhou(e); }
};
$('cfgAtalhos').onchange = (e) => definir('atalhos', e.target.checked);
$('cfgEditarAtalhos').onclick = () => abrirEditorAtalhos();

const abrirConfigOriginal = abrirConfig;
// eslint-disable-next-line no-global-assign
abrirConfig = () => {
  $('cfgAtalhos').checked = pref.atalhos;
  abrirConfigOriginal();
  carregarPastaProjetos();
};

/* ================================================================ encerrar */

async function encerrarEditor() {
  if (!(await confirmar('Encerrar o editor', 'Tudo será salvo e o editor será fechado. Para abrir de novo, use o atalho "Editor LaTeX" ou o arquivo "Abrir Editor".', 'Encerrar'))) return;
  await salvar(false);
  await api('encerrar', { corpo: {} });
  for (const filho of document.body.children) filho.hidden = true;
  document.body.append(el('div', { class: 'vazio-centro', style: 'height:100vh' },
    el('p', {}, 'O editor foi encerrado. Você já pode fechar esta aba.')));
}

/* ================================================================ comandos e menus */

comando('exportarWord', 'Exportar para Word (.docx)', () => exportarWord(), { cat: 'Arquivo' });
comando('abrirOverleaf', 'Abrir no Overleaf', () => abrirNoOverleaf(), { cat: 'Arquivo' });
comando('pastaProjetos', 'Mudar a pasta dos projetos…', () => { abrirConfig(); setTimeout(() => $('cfgPasta').focus(), 50); }, { cat: 'Arquivo' });
comando('encerrar', 'Encerrar o editor', () => encerrarEditor(), { cat: 'Arquivo' });
comando('quadro', 'Desenho à mão (quadro)…', () => abrirQuadro(), { cat: 'Inserir', atalho: 'Ctrl+Alt+D' });
comando('atalhosDigitacao', 'Atalhos de digitação…', () => abrirEditorAtalhos(), { cat: 'Editar' });
comando('ligarAtalhos', 'Usar atalhos de digitação (ff vira \\frac)', () => definir('atalhos', !pref.atalhos), { cat: 'Editar', marcado: () => pref.atalhos });
comando('substituirProjeto', 'Substituir no projeto', () => { mostrarPainel('busca', true); }, { cat: 'Editar', atalho: 'Ctrl+Shift+H' });

function inserirNoMenu(nome, depoisDe, ids) {
  const itens = MENUS.find(([n]) => n === nome)[1];
  const i = depoisDe ? itens.indexOf(depoisDe) + 1 : itens.length;
  itens.splice(i, 0, ...ids);
}
inserirNoMenu('Arquivo', 'baixarZip', ['exportarWord', 'abrirOverleaf']);
inserirNoMenu('Arquivo', 'excluirProjeto', ['-', 'pastaProjetos', 'encerrar']);
inserirNoMenu('Inserir', 'iGrafico', ['quadro']);
inserirNoMenu('Editar', 'buscarProjeto', ['substituirProjeto']);
inserirNoMenu('Editar', 'paleta', ['-', 'ligarAtalhos', 'atalhosDigitacao']);

(function registrarAtalhosNovos() {
  const teclas = { ...cm.getOption('extraKeys') };
  for (const id of ['quadro', 'substituirProjeto']) {
    const tecla = teclaCM(CMD[id].atalho);
    ATALHOS[tecla] = id;
    teclas[tecla] = () => executar(id);
  }
  cm.setOption('extraKeys', teclas);
})();

$('pdfWord').onclick = () => exportarWord().catch(falhou);
$('pdfOverleaf').onclick = () => abrirNoOverleaf().catch(falhou);
{
  const mais = [...$('barra').children].find((b) => b.textContent === 'Mais…');
  const b = el('button', { title: 'Desenho à mão (Ctrl+Alt+D)', 'aria-label': 'Desenho à mão' }, 'Desenho');
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () => abrirQuadro();
  $('barra').insertBefore(b, mais || null);
}

/* ================================================================ reconhecimento de escrita à mão (TexTeller) */

let reconPendente = null;      // imagem esperando a instalação terminar
let reconOrigemQuadro = false;
let reconConsulta = null;

function imagemDoQuadroParaReconhecer() {
  // traço preto em fundo branco, sem as linhas do fundo, recortado
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of quadro.tracos) for (const p of t.pontos) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  const margem = 24;
  const escala = 2;
  const w = Math.ceil(maxX - minX + 2 * margem);
  const h = Math.ceil(maxY - minY + 2 * margem);
  const c = document.createElement('canvas');
  c.width = w * escala;
  c.height = h * escala;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(escala, 0, 0, escala, (margem - minX) * escala, (margem - minY) * escala);
  for (const t of quadro.tracos) desenharTraco(g, { ...t, cor: '#000000', espessura: Math.max(t.espessura, 2.4) });
  return c.toDataURL('image/png').split(',')[1];
}

function arquivoParaPng(arquivo) {
  return new Promise((ok, erro) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      const fator = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * fator);
      c.height = Math.round(img.height * fator);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/png').split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Não foi possível abrir a imagem.')); };
    img.src = url;
  });
}

async function reconhecerImagem(base64, doQuadro) {
  reconOrigemQuadro = doQuadro;
  const st = await api('reconhecedor');
  if (!st.instalado) {
    reconPendente = { base64, doQuadro };
    abrirInstalacaoRecon(st);
    return;
  }
  const botao = $('quadroConverter');
  botao.disabled = true;
  botao.classList.add('ocupado');
  estado(st.carregado ? 'Reconhecendo a fórmula…' : 'Carregando o reconhecedor; na primeira vez em cada sessão isso leva até um minuto…', 'trabalhando');
  try {
    const r = await api('reconhecer', { corpo: { base64 } });
    estado('Fórmula reconhecida. Confira antes de inserir.', 'ok');
    abrirResultadoRecon(r.latex);
  } finally {
    botao.disabled = false;
    botao.classList.remove('ocupado');
  }
}

function previaRecon() {
  const tex = $('reconLatex').value.trim();
  const caixa = $('reconPrevia');
  if (!tex) { caixa.textContent = ''; return; }
  try {
    caixa.innerHTML = katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: 'ignore', macros: macrosKatex(), trust: false, maxSize: 20, maxExpand: 500 });
    caixa.classList.remove('erro');
  } catch (e) {
    caixa.textContent = 'A prévia não conseguiu montar esta fórmula: ' + (e.message || e).replace(/^KaTeX parse error: /, '');
    caixa.classList.add('erro');
  }
}
$('reconLatex').addEventListener('input', previaRecon);

function abrirResultadoRecon(latex) {
  $('reconLatex').value = latex;
  $('reconComo').value = memoria.ler('reconComo', 'auto');
  $('reconVoltar').hidden = !reconOrigemQuadro;
  previaRecon();
  $('dlgReconhecido').showModal();
  $('reconLatex').focus();
}
$('reconComo').onchange = (e) => memoria.gravar('reconComo', e.target.value);
$('reconVoltar').onclick = () => $('dlgReconhecido').close();
$('reconCopiar').onclick = async () => {
  try { await navigator.clipboard.writeText($('reconLatex').value.trim()); estado('LaTeX copiado.', 'ok'); } catch (e) { $('reconLatex').select(); }
};
$('reconInserir').onclick = () => {
  const tex = $('reconLatex').value.trim();
  if (!tex) return;
  $('dlgReconhecido').close();
  if ($('dlgQuadro').open) { quadro.tracos = []; $('dlgQuadro').close(); }
  if (!podeEditar()) return estado('Abra um arquivo .tex para inserir a fórmula.', 'erro');
  let como = $('reconComo').value;
  const linhaVazia = !cm.getLine(cm.getCursor().line).trim();
  if (como === 'auto') como = estaEmFormula() ? 'cru' : linhaVazia ? 'display' : 'inline';
  const corpo = tex.includes('\n') ? tex.replace(/\n/g, '\n  ') : tex;
  const trechos = {
    cru: tex + CURSOR,
    inline: '$' + tex + '$' + CURSOR,
    display: '\\[\n  ' + corpo + '\n\\]\n' + CURSOR,
    equation: '\\begin{equation}\n  ' + corpo + '\n  \\label{eq:' + CURSOR + '}\n\\end{equation}'
  };
  inserir(trechos[como]);
  estado('Fórmula inserida.', 'ok');
};
$('dlgReconhecido').addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); $('reconInserir').click(); }
});

$('quadroConverter').onclick = () => {
  if (!quadro.tracos.length) return estado('Escreva a fórmula no quadro primeiro.', 'erro');
  reconhecerImagem(imagemDoQuadroParaReconhecer(), true).catch(falhou);
};
$('dlgQuadro').addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); $('quadroConverter').click(); }
});
{
  const abrirQuadroOriginal = abrirQuadro;
  // eslint-disable-next-line no-global-assign
  abrirQuadro = () => {
    abrirQuadroOriginal();
    api('reconhecedor-carregar', { corpo: {} }).catch(() => {});   // deixa o modelo pronto enquanto você escreve
  };
}

// instalação, acompanhamento e remoção
function mostrarStatusRecon(st) {
  const fazendo = st.instalando;
  $('reconExplica').hidden = st.instalado && !fazendo;
  $('reconProgresso').hidden = !fazendo && !(st.erro && st.passo);
  $('reconEtapa').textContent = st.etapa ? 'Etapa ' + st.passo + ' de ' + st.total + ': ' + st.etapa : '';
  $('reconDetalhe').textContent = st.detalhe || '';
  const pct = st.detalhe && st.detalhe.match(/(\d{1,3})%/);
  $('reconBarra').parentElement.classList.toggle('indeterminada', fazendo && !pct);
  $('reconBarra').style.width = (pct ? (((st.passo - 1) + pct[1] / 100) / st.total) : (st.passo / st.total)) * 100 + '%';
  $('reconErro').hidden = !st.erro;
  $('reconErro').textContent = st.erro ? st.erro + ' Você pode tentar de novo; o que já foi baixado é aproveitado.' : '';
  $('reconInstalado').hidden = !st.instalado || fazendo;
  $('reconInstalado').textContent = st.instalado ? 'O reconhecedor está instalado' + (st.espaco ? ' e ocupa ' + (st.espaco / 1e9).toFixed(1).replace('.', ',') + ' GB' : '') +
    '. Use o botão "Converter em LaTeX" no quadro de desenho (Ctrl+Alt+D) ou Inserir > Converter imagem de fórmula em LaTeX.' : '';
  $('reconInstalar').hidden = st.instalado || fazendo;
  $('reconInstalar').textContent = st.erro ? 'Tentar de novo' : 'Instalar o reconhecedor';
  $('reconRemover').hidden = !st.instalado || fazendo;
}
async function acompanharInstalacao() {
  if (reconConsulta) return;
  const passo = async () => {
    let st;
    try { st = await api('reconhecedor'); } catch (e) { reconConsulta = setTimeout(passo, 3000); return; }
    mostrarStatusRecon(st);
    if (st.instalando) {
      if (!$('dlgRecon').open) estado('Instalando o reconhecedor: ' + st.etapa, 'trabalhando');
      reconConsulta = setTimeout(passo, 1500);
      return;
    }
    reconConsulta = null;
    if (st.instalado) {
      estado('Reconhecedor de escrita instalado.', 'ok');
      if (reconPendente) {
        const p = reconPendente;
        reconPendente = null;
        if ($('dlgRecon').open) $('dlgRecon').close();
        reconhecerImagem(p.base64, p.doQuadro).catch(falhou);
      }
    } else if (st.erro) {
      estado('A instalação do reconhecedor falhou. Abra Inserir > Reconhecimento de escrita à mão para ver o motivo.', 'erro');
    }
  };
  passo();
}
function abrirInstalacaoRecon(st) {
  mostrarStatusRecon(st || { instalado: false, instalando: false, passo: 0, total: 4 });
  if (!$('dlgRecon').open) $('dlgRecon').showModal();
  if (!st || st.instalando) acompanharInstalacao();
}
$('reconFechar').onclick = () => $('dlgRecon').close();
$('reconInstalar').onclick = async () => {
  try {
    mostrarStatusRecon(await api('reconhecedor-instalar', { corpo: {} }));
    acompanharInstalacao();
  } catch (e) {
    $('reconErro').textContent = e.message;
    $('reconErro').hidden = false;
  }
};
$('reconRemover').onclick = async () => {
  if (!(await confirmar('Remover o reconhecedor', 'Os arquivos do reconhecedor serão apagados para liberar espaço. Você pode instalar de novo quando quiser.', 'Remover'))) return;
  try {
    await api('reconhecedor-remover', { corpo: {} });
    mostrarStatusRecon(await api('reconhecedor'));
    estado('Reconhecedor removido.', 'ok');
  } catch (e) { falhou(e); }
};

async function converterImagemDeFormula() {
  if (!podeEditar()) return estado('Abra um arquivo .tex para inserir a fórmula.', 'erro');
  $('envioFormula').value = '';
  $('envioFormula').click();
}
$('envioFormula').onchange = async () => {
  const f = $('envioFormula').files[0];
  if (!f) return;
  try { await reconhecerImagem(await arquivoParaPng(f), false); } catch (e) { falhou(e); }
};

comando('formulaDeImagem', 'Converter imagem de fórmula em LaTeX…', () => converterImagemDeFormula(), { cat: 'Inserir' });
comando('reconhecedor', 'Reconhecimento de escrita à mão…', async () => abrirInstalacaoRecon(await api('reconhecedor')), { cat: 'Inserir' });
inserirNoMenu('Inserir', 'quadro', ['formulaDeImagem', 'reconhecedor']);
api('reconhecedor').then((st) => { if (st.instalando) acompanharInstalacao(); }).catch(() => {});
