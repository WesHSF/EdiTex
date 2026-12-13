'use strict';
/* Editor LaTeX — interface do IDE. */

/* ================================================================ utilidades */

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) e.append(f);
  return e;
};
const svg = (d, vb = '0 0 20 20') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', vb);
  s.innerHTML = d;
  return s;
};
const ICONES = {
  pasta: '<path d="M2 4.5h6l2 2h8v10H2z"/>',
  seta: '<path d="M2 4l4 4 4-4"/>',
  arquivo: '<path d="M5 2h7l4 4v12H5zM12 2v4h4"/>',
  tex: '<path d="M5 2h7l4 4v12H5zM12 2v4h4M8 10h5M10.5 10v5"/>',
  bib: '<path d="M4 3h8a2 2 0 012 2v12H6a2 2 0 01-2-2zM4 15a2 2 0 012-2h8M7 6.5h4"/>',
  img: '<path d="M3 4h14v12H3zM3 13l4-4 4 4 2-2 4 4"/><circle cx="13" cy="7.5" r="1.2"/>',
  pdf: '<path d="M5 2h7l4 4v12H5zM12 2v4h4M7.5 14v-4h1.5a1.2 1.2 0 010 2.4H7.5"/>',
  fechar: '<path d="M1 1l8 8M9 1L1 9"/>'
};
const memoria = {
  ler(k, padrao) {
    try { const v = localStorage.getItem('latex.' + k); return v === null ? padrao : JSON.parse(v); } catch (e) { return padrao; }
  },
  gravar(k, v) { try { localStorage.setItem('latex.' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
};
const atrasar = (fn, ms) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.cancelar = () => clearTimeout(t); return f; };
const nomeBase = (c) => c.split('/').pop();
const pastaDe = (c) => c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';
const extensao = (c) => (c.match(/\.([^./]+)$/) || [, ''])[1].toLowerCase();
const juntar = (pasta, nome) => pasta ? pasta + '/' + nome : nome;
const ehImagem = (c) => ['png', 'jpg', 'jpeg', 'gif', 'svg'].includes(extensao(c));

async function api(acao, { params, corpo, bruto } = {}) {
  return Backend.api(acao, { params, corpo, bruto });
}

function estado(texto, tipo = '') {
  $('estado').textContent = texto;
  $('estado').className = tipo;
}
const falhou = (e) => estado(e.message || String(e), 'erro');

/* ================================================================ preferências */

const PREF_PADRAO = {
  tema: 'sistema', fonte: 14, quebra: true, sugestoes: true, fechar: true, diagnostico: true, previa: true,
  ortografia: false, pdfEscuro: false, auto: 'manual', larguraLateral: 250, larguraSaida: null,
  painel: 'arquivos', lateralVisivel: true, layout: 'ambos', verCaixas: false
};
const pref = Object.fromEntries(Object.entries(PREF_PADRAO).map(([k, v]) => [k, memoria.ler(k, v)]));
function definir(k, v) { pref[k] = v; memoria.gravar(k, v); aplicarPreferencias(); }

function aplicarPreferencias() {
  const escuro = pref.tema === 'escuro' || (pref.tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  document.documentElement.dataset.pdfEscuro = pref.pdfEscuro ? '1' : '0';
  document.documentElement.style.setProperty('--tam-fonte', pref.fonte + 'px');
  document.body.dataset.layout = pref.layout;
  if (typeof cm !== 'undefined') {
    cm.setOption('lineWrapping', pref.quebra);
    cm.setOption('autoCloseBrackets', pref.fechar ? '()[]{}$$' : false);
    cm.setOption('spellcheck', pref.ortografia);
    cm.refresh();
    if (!pref.previa) esconderPrevia();
    cm.performLint();
  }
  $('lateral').hidden = !pref.lateralVisivel;
  $('divisorLateral').hidden = !pref.lateralVisivel;
  $('lateral').style.width = pref.larguraLateral + 'px';
  if (pref.larguraSaida) $('saida').style.width = pref.larguraSaida + 'px';
  $('stAuto').textContent = { manual: 'Compilação manual', salvar: 'Compila ao salvar', digitar: 'Compila ao digitar' }[pref.auto];
}

/* ================================================================ estado */

let projeto = '';
let config = { principal: null, motor: 'pdflatex', bibliografia: 'auto', paraNoErro: false };
let arquivos = [];          // [{caminho, texto, tamanho}]
let pastas = [];            // ['cap', ...]
let abas = [];              // caminhos abertos
let atual = '';             // aba ativa
const docs = new Map();     // caminho -> { doc, salvo }
let problemas = [];
let indiceProjeto = { rotulos: [], referencias: [], comandos: [] };
let motores = [];
let ferramentas = {};
let compilando = false;
let compilarDepois = false;
let pdfAtual = null;
const pastasFechadas = new Set();

/* ================================================================ CodeMirror */

const AMBIENTES_MAT = /^(equation|align|gather|multline|flalign|alignat|eqnarray|displaymath|math|dmath)\*?$/;
const AMBIENTES_LITERAIS = /^(verbatim|lstlisting|minted|comment|Verbatim)\*?$/;

CodeMirror.registerHelper('fold', 'latex', (cm, inicio) => {
  const texto = cm.getLine(inicio.line);
  const b = texto.match(/\\begin\{([^}]+)\}/);
  if (b && !texto.includes('\\end{' + b[1] + '}')) {
    let nivel = 0;
    for (let i = inicio.line; i < Math.min(cm.lastLine() + 1, inicio.line + 3000); i++) {
      const l = cm.getLine(i);
      const re = /\\(begin|end)\{([^}]+)\}/g;
      let m;
      while ((m = re.exec(l))) {
        if (m[2] !== b[1]) continue;
        nivel += m[1] === 'begin' ? 1 : -1;
        if (nivel === 0) {
          if (i === inicio.line) return undefined;
          return { from: CodeMirror.Pos(inicio.line, texto.length), to: CodeMirror.Pos(i, m.index) };
        }
      }
    }
  }
  const NIVEIS = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5 };
  const s = texto.match(/^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[[{]/);
  if (s) {
    const nivel = NIVEIS[s[1]];
    let fim = inicio.line;
    for (let i = inicio.line + 1; i <= cm.lastLine(); i++) {
      const l = cm.getLine(i);
      const t = l.match(/^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?[[{]/);
      if ((t && NIVEIS[t[1]] <= nivel) || /\\end\{document\}|\\(appendix|bibliography|printbibliography|postextual)\b/.test(l)) break;
      fim = i;
    }
    while (fim > inicio.line && !cm.getLine(fim).trim()) fim--;
    if (fim > inicio.line) return { from: CodeMirror.Pos(inicio.line, texto.length), to: CodeMirror.Pos(fim, cm.getLine(fim).length) };
  }
  return undefined;
});

function diagnosticar(texto) {
  const avisos = [];
  const linhas = texto.split('\n');
  const chaves = [];
  const ambientes = [];
  let literal = null;
  let mat = null;         // { linha, ch, tipo: '$' | '$$' }
  const P = CodeMirror.Pos;
  for (let n = 0; n < linhas.length; n++) {
    const l = linhas[n];
    if (literal) {
      const fim = l.indexOf('\\end{' + literal + '}');
      if (fim < 0) continue;
      literal = null;
    }
    if (!l.trim() && mat) {
      avisos.push({ from: P(mat.linha, mat.ch), to: P(mat.linha, mat.ch + mat.tipo.length), severity: 'warning',
        message: 'Fórmula aberta com ' + mat.tipo + ' e não fechada antes do parágrafo terminar.' });
      mat = null;
    }
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '\\') {
        const m = l.slice(i).match(/^\\(begin|end)\{([^}]*)\}/);
        if (m) {
          if (m[1] === 'begin') {
            ambientes.push({ nome: m[2], linha: n, ch: i, fim: i + m[0].length });
            if (AMBIENTES_LITERAIS.test(m[2])) { literal = m[2]; ambientes.pop(); i = l.length; break; }
          } else {
            const topo = ambientes[ambientes.length - 1];
            if (!topo) {
              avisos.push({ from: P(n, i), to: P(n, i + m[0].length), severity: 'error', message: '\\end{' + m[2] + '} sem \\begin{' + m[2] + '} antes.' });
            } else if (topo.nome !== m[2]) {
              avisos.push({ from: P(n, i), to: P(n, i + m[0].length), severity: 'error',
                message: '\\end{' + m[2] + '} fecha o ambiente \\begin{' + topo.nome + '} aberto na linha ' + (topo.linha + 1) + '.' });
              if (ambientes.some((a) => a.nome === m[2])) {
                while (ambientes.length && ambientes[ambientes.length - 1].nome !== m[2]) ambientes.pop();
                ambientes.pop();
              }
            } else ambientes.pop();
          }
          i += m[0].length - 1;
          continue;
        }
        i++;  // pula o caractere escapado (\{, \%, \$…)
        continue;
      }
      if (c === '%') break;
      if (c === '{') chaves.push({ linha: n, ch: i });
      else if (c === '}') {
        if (!chaves.length) avisos.push({ from: P(n, i), to: P(n, i + 1), severity: 'error', message: 'Esta } não tem a { correspondente.' });
        else chaves.pop();
      } else if (c === '$') {
        const duplo = l[i + 1] === '$';
        const tipo = duplo ? '$$' : '$';
        if (mat && mat.tipo === tipo) mat = null;
        else if (!mat) mat = { linha: n, ch: i, tipo };
        if (duplo) i++;
      }
    }
  }
  for (const c of chaves.slice(0, 3)) avisos.push({ from: P(c.linha, c.ch), to: P(c.linha, c.ch + 1), severity: 'error', message: 'Esta { não foi fechada.' });
  for (const a of ambientes.slice(-3)) {
    avisos.push({ from: P(a.linha, a.ch), to: P(a.linha, a.fim), severity: 'error', message: '\\begin{' + a.nome + '} sem \\end{' + a.nome + '}.' });
  }
  if (mat) avisos.push({ from: P(mat.linha, mat.ch), to: P(mat.linha, mat.ch + mat.tipo.length), severity: 'warning', message: 'Fórmula aberta com ' + mat.tipo + ' e não fechada.' });
  return avisos.slice(0, 40);
}

function anotacoes(texto, opcoes, editor) {
  const lista = [];
  const ext = extensao(atual);
  if (pref.diagnostico && ['tex', 'sty', 'cls', 'tikz'].includes(ext)) lista.push(...diagnosticar(texto));
  for (const p of problemas) {
    if (!p.linha || p.tipo === 'caixa') continue;
    const arquivo = p.arquivo || config.principal;
    if (arquivo !== atual) continue;
    const n = Math.min(p.linha - 1, editor.lastLine());
    lista.push({ from: CodeMirror.Pos(n, 0), to: CodeMirror.Pos(n, editor.getLine(n).length),
      severity: p.tipo === 'erro' ? 'error' : 'warning', message: 'Compilação: ' + p.texto });
  }
  return lista;
}

const cm = CodeMirror.fromTextArea($('codigo'), {
  mode: 'stex', lineNumbers: true, lineWrapping: pref.quebra, matchBrackets: true, indentUnit: 2, tabSize: 2,
  autoCloseBrackets: pref.fechar ? '()[]{}$$' : false, readOnly: 'nocursor', keyMap: 'sublime',
  styleActiveLine: true, spellcheck: pref.ortografia,
  // a verificação ortográfica do navegador só funciona no modo contenteditable
  inputStyle: pref.ortografia ? 'contenteditable' : 'textarea',
  highlightSelectionMatches: { minChars: 3, showToken: false, annotateScrollbar: false },
  foldGutter: true,
  foldOptions: { widget: ' … ', minFoldSize: 1, rangeFinder: (c, p) => CodeMirror.fold.latex(c, p) },
  gutters: ['CodeMirror-lint-markers', 'CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
  lint: { getAnnotations: anotacoes, delay: 500, tooltips: true },
  extraKeys: {},
  phrases: {
    'Search:': 'Buscar:', '(Use /re/ syntax for regexp search)': '(use /expressão/ para expressão regular)',
    'Replace:': 'Substituir:', 'With:': 'Por:', 'Replace all:': 'Substituir tudo:', 'Replace?': 'Substituir?',
    'Yes': 'Sim', 'No': 'Não', 'All': 'Todas', 'Stop': 'Parar', 'Jump to line:': 'Ir para a linha:',
    '(Use line:column or scroll% syntax)': '(use linha:coluna)'
  }
});
cm.setOption('foldGutter', { rangeFinder: (c, p) => CodeMirror.fold.latex(c, p) });
cm.getWrapperElement().setAttribute('lang', 'pt-BR');

/* ================================================================ inserção de trechos */

const CURSOR = '\u0001';

function inserir(trecho) {
  if (!podeEditar()) return;
  const sel = cm.getSelection();
  const inicio = cm.getCursor('from');
  const recuo = cm.getLine(inicio.line).match(/^\s*/)[0];
  let texto = trecho.replace(/\n/g, '\n' + recuo);
  if (!texto.includes(CURSOR)) texto += CURSOR;
  const pos = texto.indexOf(CURSOR);
  texto = texto.slice(0, pos) + sel + texto.slice(pos + 1).replace(new RegExp(CURSOR, 'g'), '');
  cm.replaceSelection(texto, 'start');
  const antes = texto.slice(0, pos + sel.length);
  const linhas = antes.split('\n');
  const destino = CodeMirror.Pos(inicio.line + linhas.length - 1, (linhas.length === 1 ? inicio.ch : 0) + linhas[linhas.length - 1].length);
  if (sel) cm.setSelection(CodeMirror.Pos(destino.line, destino.ch - (sel.includes('\n') ? 0 : sel.length)), destino);
  else cm.setCursor(destino);
  focarEditor();
}

const ambiente = (nome, corpo = '  ' + CURSOR, arg = '') => '\\begin{' + nome + '}' + arg + '\n' + corpo + '\n\\end{' + nome + '}';
const C = CURSOR;
const TRECHOS = {
  negrito: '\\textbf{' + C + '}', italico: '\\textit{' + C + '}', sublinhado: '\\underline{' + C + '}',
  mono: '\\texttt{' + C + '}', enfase: '\\emph{' + C + '}', mathbf: '\\mathbf{' + C + '}', mathbb: '\\mathbb{' + C + '}',
  textoMat: '\\text{' + C + '}', formula: '$' + C + '$',
  secao: '\\section{' + C + '}', subsecao: '\\subsection{' + C + '}', capitulo: '\\chapter{' + C + '}',
  equacao: ambiente('equation', '  ' + C + '\n  \\label{eq:}'), equacaoSemNumero: '\\[\n  ' + C + '\n\\]',
  align: ambiente('align*', '  ' + C + ' &= \\\\\n    &= '), cases: 'f(x) = \\begin{cases}\n  ' + C + ', & \\text{se } x \\geq 0 \\\\\n  , & \\text{se } x < 0\n\\end{cases}',
  fracao: '\\frac{' + C + '}{}', raiz: '\\sqrt{' + C + '}', soma: '\\sum_{n=1}^{\\infty} ' + C, integral: '\\int_{a}^{b} ' + C + ' \\, dx',
  limite: '\\lim_{x \\to ' + C + '} ', derivada: '\\frac{d' + C + '}{dx}',
  lista: ambiente('itemize', '  \\item ' + C), numerada: ambiente('enumerate', '  \\item ' + C),
  teorema: ambiente('theorem', '  ' + C), definicao: ambiente('definicao', '  ' + C), demonstracao: ambiente('proof', '  ' + C),
  figura: '\\begin{figure}[htb]\n  \\centering\n  \\includegraphics[width=0.7\\linewidth]{' + C + '}\n  \\caption{Legenda}\n  \\label{fig:}\n\\end{figure}',
  tikz: '\\begin{tikzpicture}\n  \\draw[->] (-0.5,0) -- (4,0) node[right] {$x$};\n  \\draw[->] (0,-0.5) -- (0,3) node[above] {$y$};\n  ' + C + '\n\\end{tikzpicture}',
  grafico: '\\begin{tikzpicture}\n  \\begin{axis}[axis lines=middle, xlabel=$x$, ylabel=$y$, domain=-2:2, samples=100]\n    \\addplot[thick, blue] {' + C + 'x^2};\n  \\end{axis}\n\\end{tikzpicture}',
  slide: '\\begin{frame}{' + C + '}\n  \n\\end{frame}', rodape: '\\footnote{' + C + '}', rotulo: '\\label{' + C + '}',
  referencia: '\\ref{' + C + '}', citacao: '\\cite{' + C + '}'
};

// Depois de fechar um diálogo, o navegador devolve o foco ao campo do editor sem que o
// CodeMirror perceba, e as teclas se perdem. Tirar e devolver o foco resolve.
function focarEditor() {
  if (!podeEditar()) return;
  const campo = cm.getInputField();
  if (document.activeElement === campo) campo.blur();
  cm.focus();
}

function podeEditar() {
  return atual && docs.has(atual) && !$('areaEditor').hidden;
}

async function inserirTabela() {
  const r = await formulario('Inserir tabela', [
    { id: 'linhas', rotulo: 'Linhas', tipo: 'numero', valor: 3, min: 1, max: 40 },
    { id: 'colunas', rotulo: 'Colunas', tipo: 'numero', valor: 3, min: 1, max: 12 },
    { id: 'bordas', rotulo: 'Linhas verticais entre as colunas', tipo: 'checkbox', valor: false }
  ], 'Inserir');
  if (!r) return;
  const L = Math.max(1, +r.linhas), K = Math.max(1, +r.colunas);
  const spec = Array(K).fill('c').join(r.bordas ? '|' : '');
  const linha = (i) => '    ' + Array.from({ length: K }, (_, j) => i === 0 ? (j === 0 ? C : 'Coluna ' + (j + 1)) : '').join(' & ') + ' \\\\';
  const corpo = [linha(0), '    \\hline', ...Array.from({ length: L - 1 }, (_, i) => linha(i + 1))];
  inserir('\\begin{table}[htb]\n  \\centering\n  \\caption{Título da tabela}\n  \\label{tab:}\n  \\begin{tabular}{' +
    (r.bordas ? '|' + spec + '|' : spec) + '}\n    \\hline\n' + corpo.join('\n') + '\n    \\hline\n  \\end{tabular}\n\\end{table}');
}

async function inserirMatriz() {
  const r = await formulario('Inserir matriz', [
    { id: 'linhas', rotulo: 'Linhas', tipo: 'numero', valor: 2, min: 1, max: 12 },
    { id: 'colunas', rotulo: 'Colunas', tipo: 'numero', valor: 2, min: 1, max: 12 },
    { id: 'tipo', rotulo: 'Delimitador', tipo: 'select', valor: 'pmatrix',
      opcoes: [['pmatrix', '( ) parênteses'], ['bmatrix', '[ ] colchetes'], ['vmatrix', '| | determinante'], ['matrix', 'sem delimitador']] }
  ], 'Inserir');
  if (!r) return;
  const L = Math.max(1, +r.linhas), K = Math.max(1, +r.colunas);
  const linhas = Array.from({ length: L }, (_, i) => '  ' + Array.from({ length: K }, (_, j) => 'a_{' + (i + 1) + (j + 1) + '}').join(' & '));
  inserir('\\begin{' + r.tipo + '}\n' + linhas.join(' \\\\\n').replace('a_{11}', C + 'a_{11}') + '\n\\end{' + r.tipo + '}');
}

/* ================================================================ autocompletar */

function itemHint(texto, desc, aplicar) {
  return {
    text: texto, displayText: texto,
    render(elemento) {
      elemento.append(el('span', {}, texto), desc ? el('span', { class: 'desc' }, desc) : '');
    },
    hint: aplicar
  };
}

function comandosConhecidos() {
  const lista = window.DADOS_COMANDOS.map(([c, d]) => [c, d]);
  const vistos = new Set(lista.map(([c]) => c.replace(/[{[].*/, '')));
  for (const u of indiceProjeto.comandos) {
    if (vistos.has(u.nome)) continue;
    vistos.add(u.nome);
    lista.push([u.nome + '{}'.repeat(Math.min(u.args, 3)), 'Seu comando: ' + u.def.slice(0, 40)]);
  }
  return lista;
}

function sugerir(editor) {
  const pos = editor.getCursor();
  const linha = editor.getLine(pos.line);
  const antes = linha.slice(0, pos.ch);
  const depois = linha.slice(pos.ch);
  const fechaDepois = depois.startsWith('}');
  const filtrar = (lista, parcial, chave = (x) => x[0]) => {
    const p = parcial.toLowerCase();
    const comeca = lista.filter((x) => chave(x).toLowerCase().startsWith(p));
    const contem = p ? lista.filter((x) => !chave(x).toLowerCase().startsWith(p) && chave(x).toLowerCase().includes(p)) : [];
    return comeca.concat(contem).slice(0, 80);
  };
  const dentroDeChaves = (parcial, itens) => ({
    list: itens, from: CodeMirror.Pos(pos.line, pos.ch - parcial.length), to: pos
  });
  const aplicarChave = (fecha) => (ed, dados, item) => {
    const fim = fecha && ed.getRange(dados.to, CodeMirror.Pos(dados.to.line, dados.to.ch + 1)) === '}'
      ? CodeMirror.Pos(dados.to.line, dados.to.ch + 1) : dados.to;
    ed.replaceRange(item.text + (fecha ? '}' : ''), dados.from, fim);
  };
  let m;

  if ((m = antes.match(/\\(begin|end)\{([\w*]*)$/))) {
    const tipo = m[1];
    const parcial = m[2];
    const usados = new Set();
    editor.getValue().replace(/\\begin\{([A-Za-z]+\*?)\}/g, (_, n) => usados.add(n));
    const lista = [...window.DADOS_AMBIENTES];
    for (const n of usados) if (!lista.some(([a]) => a === n)) lista.push([n, 'Usado neste arquivo']);
    return dentroDeChaves(parcial, filtrar(lista, parcial).map(([nome, desc]) => itemHint(nome, desc, (ed, dados) => {
      const fim = fechaDepois ? CodeMirror.Pos(dados.to.line, dados.to.ch + 1) : dados.to;
      if (tipo === 'end') { ed.replaceRange(nome + '}', dados.from, fim); return; }
      const recuo = ed.getLine(dados.from.line).match(/^\s*/)[0];
      const resto = ed.getRange(fim, CodeMirror.Pos(fim.line, ed.getLine(fim.line).length));
      const jaFechado = new RegExp('\\\\end\\{' + nome.replace(/\*/g, '\\*') + '\\}').test(
        ed.getRange(fim, CodeMirror.Pos(Math.min(ed.lastLine(), fim.line + 2), 0)));
      if (jaFechado || resto.trim()) { ed.replaceRange(nome + '}', dados.from, fim); return; }
      const corpo = nome === 'itemize' || nome === 'enumerate' ? '  \\item ' : nome === 'frame' ? '  ' : '  ';
      const arg = nome === 'frame' ? '{}' : nome === 'tabular' ? '{cc}' : nome === 'figure' || nome === 'table' ? '[htb]' : '';
      ed.replaceRange(nome + '}' + arg + '\n' + recuo + corpo + '\n' + recuo + '\\end{' + nome + '}', dados.from, fim);
      if (nome === 'frame') ed.setCursor(CodeMirror.Pos(dados.from.line, dados.from.ch + nome.length + 2));
      else ed.setCursor(CodeMirror.Pos(dados.from.line + 1, recuo.length + corpo.length));
    })));
  }
  if ((m = antes.match(/\\(?:[a-zA-Z]*ref|cref|Cref)\{([^}]*)$/))) {
    const parcial = m[1].split(',').pop().trim();
    const rotulos = todosRotulos();
    return dentroDeChaves(parcial, filtrar(rotulos, parcial, (r) => r.chave).map((r) =>
      itemHint(r.chave, r.arquivo + ':' + r.linha, aplicarChave(fechaDepois))));
  }
  if ((m = antes.match(/\\(?:[a-zA-Z]*cite[a-zA-Z]*|nocite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/))) {
    const parcial = m[1].split(',').pop().trim();
    const lista = filtrar(indiceProjeto.referencias, parcial, (r) => r.chave + ' ' + r.autor + ' ' + r.titulo)
      .filter((r) => (r.chave + ' ' + r.autor + ' ' + r.titulo).toLowerCase().includes(parcial.toLowerCase()));
    return dentroDeChaves(parcial, lista.map((r) => itemHint(r.chave, [sobrenome(r.autor), r.ano].filter(Boolean).join(', ') + ' — ' + r.titulo, aplicarChave(fechaDepois))));
  }
  if ((m = antes.match(/\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)$/))) {
    const parcial = m[1].split(',').pop().trim();
    return dentroDeChaves(parcial, filtrar(window.DADOS_PACOTES.map((p) => [p]), parcial).map(([p]) => itemHint(p, '', aplicarChave(fechaDepois))));
  }
  if ((m = antes.match(/\\(input|include|subfile|includegraphics|bibliography|addbibresource)(?:\[[^\]]*\])?\{([^}]*)$/))) {
    const tipo = m[1];
    const parcial = m[2];
    const base = pastaDe(atual);
    const relativoA = (c) => base && c.startsWith(base + '/') ? c.slice(base.length + 1) : c;
    let lista = arquivos.map((a) => a.caminho);
    if (tipo === 'includegraphics') lista = lista.filter((c) => /\.(png|jpe?g|pdf|eps)$/i.test(c));
    else if (tipo === 'bibliography') lista = lista.filter((c) => c.endsWith('.bib')).map((c) => c.slice(0, -4));
    else if (tipo === 'addbibresource') lista = lista.filter((c) => c.endsWith('.bib'));
    else lista = lista.filter((c) => c.endsWith('.tex') && c !== atual).map((c) => c.slice(0, -4));
    return dentroDeChaves(parcial, filtrar(lista.map((c) => [relativoA(c)]), parcial).map(([c]) => itemHint(c, '', aplicarChave(fechaDepois))));
  }
  if ((m = antes.match(/\\([A-Za-z]*)$/))) {
    const parcial = m[1];
    return {
      list: filtrar(comandosConhecidos(), parcial).map(([c, d]) => itemHint('\\' + c, d, (ed, dados, item) => {
        const texto = item.text.slice(1);
        ed.replaceRange(texto, dados.from, dados.to);
        const i = texto.search(/\{\}|<>/);
        if (i >= 0) ed.setCursor(CodeMirror.Pos(dados.from.line, dados.from.ch + i + 1));
        if (/^(begin|end)\{\}$/.test(texto) || /(ref|cite[a-z]*|input|include|usepackage)\{\}$/.test(texto)) {
          setTimeout(() => ed.showHint({ hint: sugerir, completeSingle: false }), 0);
        }
      })),
      from: CodeMirror.Pos(pos.line, pos.ch - parcial.length), to: pos
    };
  }
  return null;
}

const sobrenome = (autor) => (autor || '').split(/\s+and\s+/i)[0].split(',')[0].trim();

function todosRotulos() {
  const lista = indiceProjeto.rotulos.filter((r) => !docs.has(r.arquivo));
  for (const [caminho, d] of docs) {
    if (!caminho.endsWith('.tex')) continue;
    d.doc.getValue().split('\n').forEach((l, n) => {
      l.replace(/(?<!\\)%.*/, '').replace(/\\label\{([^}]+)\}/g, (_, chave) => {
        lista.push({ chave, arquivo: caminho, linha: n + 1, contexto: l.trim().slice(0, 120) });
      });
    });
  }
  return lista;
}

function gatilhoSugestao(editor, ch) {
  if (!pref.sugestoes) return;
  const pos = editor.getCursor();
  const antes = editor.getLine(pos.line).slice(0, pos.ch);
  const abreChave = (ch === '{' || ch === ',') &&
    /\\(begin|end|[a-zA-Z]*ref|cref|[a-zA-Z]*cite[a-zA-Z]*|usepackage|input|include|includegraphics|bibliography|addbibresource)\*?(\[[^\]]*\])*\{[^}]*$/.test(antes);
  if (abreChave) {
    // a lista de comandos pode estar aberta: fecha e abre a lista do novo contexto
    setTimeout(() => editor.showHint({ hint: sugerir, completeSingle: false, closeCharacters: /[\s()\[\];>]/ }), 0);
  } else if (!editor.state.completionActive && /^[A-Za-z]$/.test(ch) && /\\[A-Za-z]{2,}$/.test(antes)) {
    editor.showHint({ hint: sugerir, completeSingle: false, closeCharacters: /[\s()\[\];>{]/ });
  }
}
cm.on('inputRead', (editor, mudanca) => gatilhoSugestao(editor, mudanca.text[mudanca.text.length - 1].slice(-1)));
// o fechamento automático de chaves trata o "{" sem gerar inputRead
cm.on('keyHandled', (editor, nome) => { if (nome === "'{'") gatilhoSugestao(editor, '{'); });

/* ================================================================ comandos, menus e atalhos */

const CMD = {};
function comando(id, titulo, acao, extra = {}) { CMD[id] = { id, titulo, acao, ...extra }; }
function executar(id) {
  const c = CMD[id];
  if (!c) return;
  fecharMenus();
  try {
    const r = c.acao();
    if (r && r.catch) r.catch(falhou);
  } catch (e) { falhou(e); }
}

const ed = (fn) => () => { if (podeEditar()) { fn(cm); cm.focus(); } };
const trecho = (nome) => () => inserir(TRECHOS[nome]);

// Arquivo
comando('novoProjeto', 'Novo projeto…', () => novoProjeto(), { cat: 'Arquivo' });
comando('abrirProjeto', 'Abrir projeto…', () => abrirDialogoProjetos(), { cat: 'Arquivo', atalho: 'Ctrl+O' });
comando('abrirRapido', 'Ir para arquivo…', () => abrirPaleta('arquivos'), { cat: 'Arquivo', atalho: 'Ctrl+P' });
comando('novoArquivo', 'Novo arquivo…', () => novoArquivo(), { cat: 'Arquivo', atalho: 'Alt+N' });
comando('novaPasta', 'Nova pasta…', () => novaPasta(), { cat: 'Arquivo' });
comando('enviar', 'Enviar arquivos…', () => escolherEnvio(''), { cat: 'Arquivo' });
comando('salvar', 'Salvar', () => salvar(true), { cat: 'Arquivo', atalho: 'Ctrl+S' });
comando('baixarPdf', 'Baixar PDF', () => baixarPdf(), { cat: 'Arquivo' });
comando('baixarZip', 'Baixar projeto (.zip)', () => baixarZip(projeto), { cat: 'Arquivo' });
comando('renomearProjeto', 'Renomear projeto…', () => renomearProjeto(projeto), { cat: 'Arquivo' });
comando('duplicarProjeto', 'Duplicar projeto…', () => duplicarProjeto(projeto), { cat: 'Arquivo' });
comando('excluirProjeto', 'Excluir projeto…', () => excluirProjeto(projeto), { cat: 'Arquivo' });
// Editar
comando('desfazer', 'Desfazer', ed((c) => c.undo()), { cat: 'Editar', atalho: 'Ctrl+Z', soMostra: true });
comando('refazer', 'Refazer', ed((c) => c.redo()), { cat: 'Editar', atalho: 'Ctrl+Y', soMostra: true });
comando('buscar', 'Buscar no arquivo', ed((c) => c.execCommand('find')), { cat: 'Editar', atalho: 'Ctrl+F' });
comando('substituir', 'Substituir no arquivo', ed((c) => c.execCommand('replace')), { cat: 'Editar', atalho: 'Ctrl+H' });
comando('buscarProjeto', 'Buscar no projeto', () => mostrarPainel('busca', true), { cat: 'Editar', atalho: 'Ctrl+Shift+F' });
comando('irLinha', 'Ir para a linha…', ed((c) => c.execCommand('jumpToLine')), { cat: 'Editar', atalho: 'Ctrl+G' });
comando('comentar', 'Comentar ou descomentar linhas', ed((c) => c.toggleComment({ lineComment: '%' })), { cat: 'Editar', atalho: 'Ctrl+/' });
comando('duplicarLinha', 'Duplicar linha', ed((c) => c.execCommand('duplicateLine')), { cat: 'Editar', atalho: 'Ctrl+Shift+D', soMostra: true });
comando('proximaOcorrencia', 'Selecionar a próxima ocorrência', ed((c) => c.execCommand('selectNextOccurrence')), { cat: 'Editar', atalho: 'Ctrl+D', soMostra: true });
comando('moverCima', 'Mover linha para cima', ed((c) => c.execCommand('swapLineUp')), { cat: 'Editar', atalho: 'Ctrl+Shift+Up', soMostra: true });
comando('moverBaixo', 'Mover linha para baixo', ed((c) => c.execCommand('swapLineDown')), { cat: 'Editar', atalho: 'Ctrl+Shift+Down', soMostra: true });
comando('recolher', 'Recolher todos os ambientes e seções', ed((c) => c.execCommand('foldAll')), { cat: 'Editar' });
comando('expandir', 'Expandir tudo', ed((c) => c.execCommand('unfoldAll')), { cat: 'Editar' });
comando('paleta', 'Todos os comandos…', () => abrirPaleta('comandos'), { cat: 'Editar', atalho: 'Ctrl+Shift+P' });
// Inserir
comando('iSecao', 'Seção', trecho('secao'), { cat: 'Inserir' });
comando('iSubsecao', 'Subseção', trecho('subsecao'), { cat: 'Inserir' });
comando('iCapitulo', 'Capítulo', trecho('capitulo'), { cat: 'Inserir' });
comando('iFormula', 'Fórmula no texto ($…$)', trecho('formula'), { cat: 'Inserir', atalho: 'Ctrl+M' });
comando('iEquacao', 'Equação numerada', trecho('equacao'), { cat: 'Inserir', atalho: 'Ctrl+Shift+M' });
comando('iEquacaoSem', 'Equação sem número (\\[ \\])', trecho('equacaoSemNumero'), { cat: 'Inserir' });
comando('iAlign', 'Equações alinhadas', trecho('align'), { cat: 'Inserir' });
comando('iCases', 'Função definida por partes', trecho('cases'), { cat: 'Inserir' });
comando('iMatriz', 'Matriz…', () => inserirMatriz(), { cat: 'Inserir' });
comando('iTabela', 'Tabela…', () => inserirTabela(), { cat: 'Inserir' });
comando('iFigura', 'Figura (imagem)', trecho('figura'), { cat: 'Inserir' });
comando('iTikz', 'Desenho TikZ', trecho('tikz'), { cat: 'Inserir' });
comando('iGrafico', 'Gráfico de função (pgfplots)', trecho('grafico'), { cat: 'Inserir' });
comando('iLista', 'Lista com marcadores', trecho('lista'), { cat: 'Inserir' });
comando('iNumerada', 'Lista numerada', trecho('numerada'), { cat: 'Inserir' });
comando('iTeorema', 'Teorema', trecho('teorema'), { cat: 'Inserir' });
comando('iDefinicao', 'Definição', trecho('definicao'), { cat: 'Inserir' });
comando('iDemonstracao', 'Demonstração', trecho('demonstracao'), { cat: 'Inserir' });
comando('iSlide', 'Slide (Beamer)', trecho('slide'), { cat: 'Inserir' });
comando('iRotulo', 'Rótulo (\\label)', trecho('rotulo'), { cat: 'Inserir' });
comando('iReferencia', 'Referência cruzada (\\ref)', () => { trecho('referencia')(); cm.showHint({ hint: sugerir, completeSingle: false }); }, { cat: 'Inserir' });
comando('iCitacao', 'Citação (\\cite)', () => { trecho('citacao')(); cm.showHint({ hint: sugerir, completeSingle: false }); }, { cat: 'Inserir' });
comando('iRodape', 'Nota de rodapé', trecho('rodape'), { cat: 'Inserir' });
comando('iSimbolo', 'Símbolo matemático…', () => mostrarPainel('simbolos', true), { cat: 'Inserir' });
// Formatar
comando('fNegrito', 'Negrito', trecho('negrito'), { cat: 'Formatar', atalho: 'Ctrl+B' });
comando('fItalico', 'Itálico', trecho('italico'), { cat: 'Formatar', atalho: 'Ctrl+I' });
comando('fSublinhado', 'Sublinhado', trecho('sublinhado'), { cat: 'Formatar', atalho: 'Ctrl+U' });
comando('fEnfase', 'Ênfase', trecho('enfase'), { cat: 'Formatar' });
comando('fMono', 'Monoespaçado', trecho('mono'), { cat: 'Formatar' });
comando('fMathbf', 'Negrito em fórmula (\\mathbf)', trecho('mathbf'), { cat: 'Formatar' });
comando('fMathbb', 'Conjunto numérico (\\mathbb)', trecho('mathbb'), { cat: 'Formatar' });
comando('fTexto', 'Texto dentro de fórmula (\\text)', trecho('textoMat'), { cat: 'Formatar' });
comando('fRecuoMais', 'Aumentar recuo', ed((c) => c.execCommand('indentMore')), { cat: 'Formatar', atalho: 'Ctrl+]' });
comando('fRecuoMenos', 'Diminuir recuo', ed((c) => c.execCommand('indentLess')), { cat: 'Formatar', atalho: 'Ctrl+[' });
// Exibir
comando('vArquivos', 'Painel de arquivos', () => mostrarPainel('arquivos', true), { cat: 'Exibir', atalho: 'Ctrl+Shift+E' });
comando('vSimbolos', 'Painel de símbolos', () => mostrarPainel('simbolos', true), { cat: 'Exibir' });
comando('vReferencias', 'Painel de referências', () => mostrarPainel('referencias', true), { cat: 'Exibir' });
comando('vHistorico', 'Histórico de versões', () => mostrarPainel('historico', true), { cat: 'Exibir' });
comando('vLateral', 'Mostrar ou esconder a barra lateral', () => definir('lateralVisivel', !pref.lateralVisivel), { cat: 'Exibir', atalho: 'Ctrl+Alt+B' });
comando('vAmbos', 'Editor e PDF lado a lado', () => definir('layout', 'ambos'), { cat: 'Exibir', marcado: () => pref.layout === 'ambos', grupo: 'Disposição' });
comando('vEditor', 'Só o editor', () => definir('layout', 'editor'), { cat: 'Exibir', marcado: () => pref.layout === 'editor', grupo: 'Disposição' });
comando('vPdf', 'Só o PDF', () => definir('layout', 'pdf'), { cat: 'Exibir', marcado: () => pref.layout === 'pdf', grupo: 'Disposição' });
comando('vTema', 'Alternar tema claro e escuro', () => definir('tema', document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro'), { cat: 'Exibir' });
comando('vFonteMais', 'Aumentar a letra do editor', () => definir('fonte', Math.min(28, pref.fonte + 1)), { cat: 'Exibir', atalho: 'Ctrl+=' });
comando('vFonteMenos', 'Diminuir a letra do editor', () => definir('fonte', Math.max(10, pref.fonte - 1)), { cat: 'Exibir', atalho: 'Ctrl+-' });
comando('vPrevia', 'Mostrar a fórmula sob o cursor', () => definir('previa', !pref.previa), { cat: 'Exibir', marcado: () => pref.previa });
comando('vQuebra', 'Quebrar linhas longas', () => definir('quebra', !pref.quebra), { cat: 'Exibir', marcado: () => pref.quebra });
comando('vConfig', 'Configurações…', () => abrirConfig(), { cat: 'Exibir', atalho: 'Ctrl+,' });
// Compilar
comando('compilar', 'Compilar', () => compilar(), { cat: 'Compilar', atalho: 'Ctrl+Enter' });
comando('compilarDoZero', 'Limpar arquivos auxiliares e compilar', () => limparAuxiliares(true), { cat: 'Compilar' });
comando('parar', 'Parar a compilação', () => pararCompilacao(), { cat: 'Compilar' });
comando('limpar', 'Limpar arquivos auxiliares', () => limparAuxiliares(false), { cat: 'Compilar' });
for (const [id, nome] of [['manual', 'Desligada'], ['salvar', 'Ao salvar (Ctrl+S)'], ['digitar', 'Enquanto digito']]) {
  comando('auto_' + id, nome, () => definir('auto', id), { cat: 'Compilar', grupo: 'Compilação automática', marcado: () => pref.auto === id, paleta: 'Compilação automática: ' + nome[0].toLowerCase() + nome.slice(1) });
}
for (const [id, nome] of [['pdflatex', 'pdfLaTeX'], ['xelatex', 'XeLaTeX'], ['lualatex', 'LuaLaTeX']]) {
  comando('motor_' + id, nome, () => mudarConfig({ motor: id }), { cat: 'Compilar', grupo: 'Compilador', marcado: () => config.motor === id, ativo: () => motores.includes(id), paleta: 'Compilador: ' + nome });
}
for (const [id, nome] of [['auto', 'Automática'], ['bibtex', 'BibTeX'], ['biber', 'Biber (biblatex)'], ['nenhuma', 'Não processar']]) {
  comando('bib_' + id, nome, () => mudarConfig({ bibliografia: id }), { cat: 'Compilar', grupo: 'Bibliografia', marcado: () => config.bibliografia === id, paleta: 'Bibliografia: ' + nome });
}
comando('pararNoErro', 'Parar no primeiro erro', () => mudarConfig({ paraNoErro: !config.paraNoErro }), { cat: 'Compilar', marcado: () => config.paraNoErro });
comando('principal', 'Definir o arquivo principal…', () => abrirConfig(), { cat: 'Compilar' });
comando('syncPdf', 'Mostrar no PDF o trecho do cursor', () => syncParaPdf(), { cat: 'Compilar', atalho: 'Ctrl+Alt+J' });
comando('syncCodigo', 'Ir ao código do trecho visível no PDF', () => syncDoCentro(), { cat: 'Compilar', atalho: 'Ctrl+Alt+K' });
comando('tikz', 'Prévia da figura TikZ sob o cursor', () => previaTikz(true), { cat: 'Compilar', atalho: 'Ctrl+Alt+T' });
comando('palavras', 'Contar palavras', () => contarProjeto(), { cat: 'Compilar' });
comando('doi', 'Adicionar referência pelo DOI…', () => adicionarDoi(), { cat: 'Inserir' });
// Ajuda
comando('atalhos', 'Atalhos de teclado', () => mostrarAtalhos(), { cat: 'Ajuda', atalho: 'F1' });
comando('sobre', 'Sobre o Editor LaTeX', () => sobre(), { cat: 'Ajuda' });

const MENUS = [
  ['Arquivo', ['novoProjeto', 'abrirProjeto', 'abrirRapido', '-', 'novoArquivo', 'novaPasta', 'enviar', '-', 'salvar', 'baixarPdf', 'baixarZip', '-', 'renomearProjeto', 'duplicarProjeto', 'excluirProjeto']],
  ['Editar', ['desfazer', 'refazer', '-', 'buscar', 'substituir', 'buscarProjeto', 'irLinha', '-', 'comentar', 'duplicarLinha', 'proximaOcorrencia', 'moverCima', 'moverBaixo', '-', 'recolher', 'expandir', '-', 'paleta']],
  ['Inserir', ['iCapitulo', 'iSecao', 'iSubsecao', '-', 'iFormula', 'iEquacao', 'iEquacaoSem', 'iAlign', 'iCases', 'iMatriz', 'iSimbolo', '-', 'iFigura', 'iTabela', 'iTikz', 'iGrafico', '-', 'iLista', 'iNumerada', 'iTeorema', 'iDefinicao', 'iDemonstracao', 'iSlide', '-', 'iRotulo', 'iReferencia', 'iCitacao', 'doi', 'iRodape']],
  ['Formatar', ['fNegrito', 'fItalico', 'fSublinhado', 'fEnfase', 'fMono', '-', 'fMathbf', 'fMathbb', 'fTexto', '-', 'fRecuoMais', 'fRecuoMenos']],
  ['Exibir', ['vArquivos', 'vSimbolos', 'vReferencias', 'vHistorico', 'vLateral', '-', 'vAmbos', 'vEditor', 'vPdf', '-', 'vTema', 'vFonteMais', 'vFonteMenos', 'vPrevia', 'vQuebra', '-', 'vConfig']],
  ['Compilar', ['compilar', 'compilarDoZero', 'parar', '-', 'auto_manual', 'auto_salvar', 'auto_digitar', '-', 'motor_pdflatex', 'motor_xelatex', 'motor_lualatex', '-', 'bib_auto', 'bib_bibtex', 'bib_biber', 'bib_nenhuma', '-', 'pararNoErro', 'limpar', 'principal', '-', 'syncPdf', 'syncCodigo', 'tikz', 'palavras']],
  ['Ajuda', ['atalhos', 'sobre']]
];
const MENU_COMPILAR = ['auto_manual', 'auto_salvar', 'auto_digitar', '-', 'motor_pdflatex', 'motor_xelatex', 'motor_lualatex', '-', 'bib_auto', 'bib_bibtex', 'bib_biber', 'bib_nenhuma', '-', 'pararNoErro', 'compilarDoZero', 'limpar'];

let menuAberto = null;
function abrirMenu(itens, ancora, alinhar = 'esquerda') {
  const menu = $('menuFlutuante');
  menu.replaceChildren();
  let grupoAnterior = null;
  for (const item of itens) {
    if (item === '-') { menu.append(el('hr')); grupoAnterior = null; continue; }
    if (typeof item === 'object') {   // item avulso { titulo, acao, perigo }
      menu.append(el('button', { role: 'menuitem', onclick: () => { fecharMenus(); item.acao(); } },
        el('span', { class: 'marca' }), el('span', { class: 'texto' }, item.titulo)));
      continue;
    }
    const c = CMD[item];
    if (c.grupo && c.grupo !== grupoAnterior) menu.append(el('div', { class: 'titulo-grupo' }, c.grupo));
    grupoAnterior = c.grupo || null;
    const ativo = c.ativo ? c.ativo() : true;
    menu.append(el('button', { role: c.marcado ? 'menuitemcheckbox' : 'menuitem', disabled: !ativo, 'aria-checked': c.marcado ? String(!!c.marcado()) : null,
      onclick: () => executar(item) },
    el('span', { class: 'marca' }, c.marcado && c.marcado() ? '✓' : ''), el('span', { class: 'texto' }, c.titulo),
    c.atalho ? el('span', { class: 'atalho' }, c.atalho) : ''));
  }
  menu.hidden = false;
  const r = ancora.getBoundingClientRect();
  const w = menu.offsetWidth;
  let x = alinhar === 'direita' ? r.right - w : r.left;
  x = Math.max(4, Math.min(x, innerWidth - w - 4));
  menu.style.left = x + 'px';
  menu.style.top = Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 4) + 'px';
  menuAberto = ancora;
  const primeiro = menu.querySelector('button:not([disabled])');
  if (primeiro && document.activeElement !== cm.getInputField()) primeiro.focus({ preventScroll: true });
}
function abrirMenuEm(itens, x, y) {
  abrirMenu(itens, { getBoundingClientRect: () => ({ left: x, right: x, bottom: y }) });
}
function fecharMenus() {
  $('menuFlutuante').hidden = true;
  for (const b of $('menus').children) b.classList.remove('aberto');
  menuAberto = null;
}
document.addEventListener('mousedown', (e) => {
  if (!$('menuFlutuante').hidden && !e.target.closest('#menuFlutuante') && e.target !== menuAberto && !e.target.closest('#menus')) fecharMenus();
});
$('menuFlutuante').addEventListener('keydown', (e) => {
  const itens = [...$('menuFlutuante').querySelectorAll('button:not([disabled])')];
  const i = itens.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); itens[(i + 1) % itens.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); itens[(i - 1 + itens.length) % itens.length].focus(); }
  if (e.key === 'Escape') { fecharMenus(); cm.focus(); }
});

for (const [nome, itens] of MENUS) {
  const b = el('button', { 'aria-haspopup': 'true' }, nome);
  b.addEventListener('click', () => {
    if (menuAberto === b) return fecharMenus();
    fecharMenus();
    b.classList.add('aberto');
    abrirMenu(itens, b);
  });
  b.addEventListener('mouseenter', () => {
    if (menuAberto && menuAberto.parentElement === $('menus') && menuAberto !== b) b.click();
  });
  $('menus').append(b);
}

// atalhos: "Ctrl+Shift+P" -> "Shift-Ctrl-P" (formato do CodeMirror)
function teclaCM(atalho) {
  const partes = atalho.split('+');
  let tecla = partes.pop();
  const mapa = { Enter: 'Enter', Up: 'Up', Down: 'Down', '=': '=', '-': '-', '/': '/', ',': ',', '[': '[', ']': ']' };
  tecla = mapa[tecla] || tecla;
  let nome = tecla;
  if (partes.includes('Alt')) nome = 'Alt-' + nome;
  if (partes.includes('Ctrl')) nome = 'Ctrl-' + nome;
  if (partes.includes('Shift')) nome = 'Shift-' + nome;
  return nome;
}
const ATALHOS = {};
for (const c of Object.values(CMD)) {
  if (c.atalho && !c.soMostra) ATALHOS[teclaCM(c.atalho)] = c.id;
}
ATALHOS['Shift-Ctrl-='] = 'vFonteMais';
ATALHOS['Ctrl-Space'] = null;
const extra = {};
for (const [tecla, id] of Object.entries(ATALHOS)) {
  if (id) extra[tecla] = () => executar(id);
}
Object.assign(extra, {
  'Ctrl-Space': (c) => c.showHint({ hint: sugerir, completeSingle: false }),
  Tab: (c) => {
    if (c.somethingSelected()) return c.indentSelection('add');
    c.replaceSelection('  ');
  },
  'Shift-Tab': (c) => c.indentSelection('subtract'),
  Esc: (c) => { esconderPrevia(); if (c.getSelections().length > 1) c.execCommand('singleSelectionTop'); }
});
cm.setOption('extraKeys', extra);

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  if (e.key === 'Escape') { fecharMenus(); esconderDica(); return; }
  if (e.target.closest && e.target.closest('dialog')) return;
  const nome = CodeMirror.keyName(e);
  if (nome && nome in ATALHOS && ATALHOS[nome]) {
    const dentroDeCampo = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (dentroDeCampo && !e.ctrlKey && !e.altKey && e.key !== 'F1') return;
    e.preventDefault();
    executar(ATALHOS[nome]);
  }
});

/* ================================================================ paleta de comandos e de arquivos */

let paletaModo = 'comandos';
let paletaItens = [];
let paletaSel = 0;

function pontuar(texto, consulta) {
  if (!consulta) return { pontos: 1, marcas: [] };
  const t = texto.toLowerCase();
  const q = consulta.toLowerCase();
  const i = t.indexOf(q);
  if (i >= 0) return { pontos: 100 - i, marcas: Array.from({ length: q.length }, (_, k) => i + k) };
  const marcas = [];
  let j = 0;
  for (let k = 0; k < t.length && j < q.length; k++) if (t[k] === q[j]) { marcas.push(k); j++; }
  return j === q.length ? { pontos: 10 - (marcas[marcas.length - 1] - marcas[0]) / t.length, marcas } : null;
}
function destacarTexto(texto, marcas) {
  const s = new Set(marcas);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < texto.length; i++) frag.append(s.has(i) ? el('b', {}, texto[i]) : texto[i]);
  return frag;
}
function abrirPaleta(modo) {
  paletaModo = modo;
  $('paletaBusca').value = '';
  $('paletaBusca').placeholder = modo === 'comandos' ? 'Digite um comando: compilar, tabela, tema…' : 'Digite o nome de um arquivo';
  $('dlgPaleta').showModal();
  filtrarPaleta();
}
function filtrarPaleta() {
  const q = $('paletaBusca').value.trim();
  let base;
  if (paletaModo === 'comandos') {
    base = Object.values(CMD).filter((c) => (c.ativo ? c.ativo() : true)).map((c) => ({
      texto: c.paleta || c.titulo, cat: c.cat, atalho: c.atalho || '', acao: () => executar(c.id)
    }));
  } else {
    base = arquivos.map((a) => ({ texto: a.caminho, cat: extensao(a.caminho), atalho: '', acao: () => abrir(a.caminho).catch(falhou) }));
  }
  paletaItens = base.map((it) => ({ ...it, p: pontuar(it.texto, q) })).filter((it) => it.p)
    .sort((a, b) => b.p.pontos - a.p.pontos).slice(0, 60);
  paletaSel = 0;
  $('paletaLista').replaceChildren(...paletaItens.map((it, i) => el('li', {
    class: i === 0 ? 'sel' : '', onmousemove: () => marcarPaleta(i), onclick: () => escolherPaleta(i)
  }, el('span', { class: 'cat' }, it.cat || ''), el('span', { class: 'nome' }, destacarTexto(it.texto, it.p.marcas)),
  el('span', { class: 'atalho' }, it.atalho))));
  if (!paletaItens.length) $('paletaLista').append(el('li', { class: 'vazio' }, 'Nada encontrado.'));
}
function marcarPaleta(i) {
  const lis = $('paletaLista').children;
  if (lis[paletaSel]) lis[paletaSel].classList.remove('sel');
  paletaSel = i;
  if (lis[i]) { lis[i].classList.add('sel'); lis[i].scrollIntoView({ block: 'nearest' }); }
}
function escolherPaleta(i) {
  const it = paletaItens[i];
  $('dlgPaleta').close();
  if (it) setTimeout(it.acao, 0);
}
$('paletaBusca').addEventListener('input', filtrarPaleta);
$('paletaBusca').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); marcarPaleta(Math.min(paletaItens.length - 1, paletaSel + 1)); }
  if (e.key === 'ArrowUp') { e.preventDefault(); marcarPaleta(Math.max(0, paletaSel - 1)); }
  if (e.key === 'Enter') { e.preventDefault(); escolherPaleta(paletaSel); }
});
$('dlgPaleta').addEventListener('click', (e) => { if (e.target === $('dlgPaleta')) $('dlgPaleta').close(); });

/* ================================================================ diálogos */

function formulario(titulo, campos, ok = 'OK', texto = '') {
  const dlg = $('dlgForm');
  $('formTitulo').textContent = titulo;
  $('formOk').textContent = ok;
  $('formOk').className = /excluir|restaurar/i.test(ok) ? 'primario' : 'primario';
  const caixa = $('formCampos');
  caixa.replaceChildren();
  for (const t of [].concat(texto || [])) caixa.append(el('p', {}, t));
  $('formCancelar').hidden = !campos.length && ok === 'Fechar';
  for (const c of campos) {
    let campo;
    if (c.tipo === 'select') {
      campo = el('select', { id: 'f_' + c.id }, c.opcoes.map(([v, t]) => el('option', { value: v }, t)));
      campo.value = c.valor;
    } else if (c.tipo === 'textarea') {
      campo = el('textarea', { id: 'f_' + c.id, rows: 4 });
      campo.value = c.valor || '';
    } else if (c.tipo === 'checkbox') {
      campo = el('input', { type: 'checkbox', id: 'f_' + c.id });
      campo.checked = !!c.valor;
      caixa.append(el('label', { class: 'linha' }, campo, c.rotulo));
      continue;
    } else {
      campo = el('input', { id: 'f_' + c.id, type: c.tipo === 'numero' ? 'number' : 'text', autocomplete: 'off',
        required: c.obrigatorio, min: c.min, max: c.max, placeholder: c.dica || '' });
      campo.value = c.valor ?? '';
    }
    caixa.append(el('label', {}, c.rotulo, campo));
    if (c.ajuda) caixa.append(el('p', { class: 'ajuda' }, c.ajuda));
  }
  dlg.returnValue = '';
  dlg.showModal();
  const primeiro = caixa.querySelector('input:not([type=checkbox]), select, textarea');
  if (primeiro) { primeiro.focus(); if (primeiro.select) primeiro.select(); }
  return new Promise((resolver) => {
    dlg.addEventListener('close', () => {
      if (dlg.returnValue !== 'ok') return resolver(null);
      const r = {};
      for (const c of campos) {
        const f = $('f_' + c.id);
        r[c.id] = c.tipo === 'checkbox' ? f.checked : f.value.trim();
      }
      resolver(r);
    }, { once: true });
  });
}
const confirmar = (titulo, texto, ok) => formulario(titulo, [], ok, texto).then((r) => !!r);
for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => setTimeout(focarEditor, 0));

function mostrarAtalhos() {
  const linhas = Object.values(CMD).filter((c) => c.atalho).map((c) => el('tr', {}, el('td', {}, c.titulo), el('td', {}, c.atalho)));
  linhas.push(el('tr', {}, el('td', {}, 'Sugerir comandos, rótulos, citações e arquivos'), el('td', {}, 'Ctrl+Space')));
  linhas.push(el('tr', {}, el('td', {}, 'Ir para a definição de \\ref, \\cite ou \\input'), el('td', {}, 'Ctrl+clique')));
  linhas.push(el('tr', {}, el('td', {}, 'Vários cursores'), el('td', {}, 'Ctrl+clique (fora de links)')));
  linhas.push(el('tr', {}, el('td', {}, 'Ir do PDF para o código'), el('td', {}, 'Duplo clique no PDF')));
  linhas.push(el('tr', {}, el('td', {}, 'Zoom do PDF'), el('td', {}, 'Ctrl+roda do mouse')));
  $('tabelaAtalhos').replaceChildren(...linhas);
  $('dlgAtalhos').showModal();
}

function sobre() {
  formulario('Editor LaTeX', [], 'Fechar',
    'Ambiente de escrita LaTeX que roda no seu computador. Compilador: ' + (motores.join(', ') || 'nenhum encontrado') +
    '. Ferramentas: ' + Object.entries(ferramentas).filter(([, v]) => v).map(([k]) => k).join(', ') +
    '. Seus projetos ficam guardados neste navegador.');
}

/* ================================================================ projetos */

async function listarInicio() {
  return api('inicio');
}

async function novoProjeto() {
  const { modelos } = await listarInicio();
  const r = await formulario('Novo projeto', [
    { id: 'nome', rotulo: 'Nome do projeto', obrigatorio: true, dica: 'Ex.: Cálculo II — lista 3' },
    { id: 'modelo', rotulo: 'Modelo', tipo: 'select', valor: modelos.includes('Em branco') ? 'Em branco' : modelos[0], opcoes: modelos.map((m) => [m, m]) }
  ], 'Criar projeto');
  if (!r || !r.nome) return;
  const nome = r.nome.replace(/[—–]/g, '-').replace(/[^\p{L}\p{N}_ \-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const { nome: criado } = await api('projeto', { corpo: { nome, modelo: r.modelo } });
  $('dlgProjetos').close();
  await abrirProjeto(criado);
  compilar();
}

async function abrirDialogoProjetos() {
  const { projetos } = await listarInicio();
  $('listaProjetos').replaceChildren(...projetos.map((p) => el('li', { class: p === projeto ? 'atual' : '' },
    el('span', { class: 'nome-proj', onclick: () => { $('dlgProjetos').close(); abrirProjeto(p).catch(falhou); } }, p),
    el('button', { onclick: () => { $('dlgProjetos').close(); abrirProjeto(p).catch(falhou); } }, 'Abrir'),
    el('button', { onclick: () => renomearProjeto(p).then(abrirDialogoProjetos).catch(falhou) }, 'Renomear'),
    el('button', { onclick: () => duplicarProjeto(p).then(abrirDialogoProjetos).catch(falhou) }, 'Duplicar'),
    el('button', { onclick: () => baixarZip(p).catch(falhou) }, '.zip'),
    el('button', { class: 'perigo', onclick: () => excluirProjeto(p).then(abrirDialogoProjetos).catch(falhou) }, 'Excluir'))));
  if (!projetos.length) $('listaProjetos').append(el('li', {}, 'Nenhum projeto ainda.'));
  if (!$('dlgProjetos').open) $('dlgProjetos').showModal();
}
$('fecharProjetos').onclick = () => $('dlgProjetos').close();
$('btnProjeto').onclick = () => abrirDialogoProjetos().catch(falhou);

async function renomearProjeto(nome) {
  if (!nome) return;
  const r = await formulario('Renomear projeto', [{ id: 'novo', rotulo: 'Novo nome', valor: nome, obrigatorio: true }], 'Renomear');
  if (!r || r.novo === nome) return;
  if (nome === projeto) await salvar(false);
  const { nome: novo } = await api('renomear-projeto', { corpo: { projeto: nome, novo: r.novo } });
  if (nome === projeto) await abrirProjeto(novo, true);
}
async function duplicarProjeto(nome) {
  if (!nome) return;
  const r = await formulario('Duplicar projeto', [{ id: 'novo', rotulo: 'Nome da cópia', valor: nome + ' - copia', obrigatorio: true }], 'Duplicar');
  if (!r) return;
  if (nome === projeto) await salvar(false);
  await api('duplicar-projeto', { corpo: { projeto: nome, novo: r.novo } });
  estado('Cópia "' + r.novo + '" criada.', 'ok');
}
async function excluirProjeto(nome) {
  if (!nome) return;
  if (!(await confirmar('Excluir projeto', 'O projeto "' + nome + '" vai para a pasta projetos/.lixeira, de onde você pode recuperá-lo pelo Explorador de Arquivos.', 'Excluir projeto'))) return;
  await api('excluir-projeto', { corpo: { projeto: nome } });
  if (nome === projeto) {
    projeto = '';
    const { projetos } = await listarInicio();
    if (projetos.length) await abrirProjeto(projetos[0]);
    else { limparTudo(); abrirDialogoProjetos(); }
  }
}
async function baixarZip(nome) {
  if (!nome) return;
  if (nome === projeto) await salvar(false);
  const blob = await api('zip', { params: { projeto: nome }, bruto: true });
  baixar(blob, nome + '.zip');
}
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function baixarPdf() {
  if (!pdfAtual) return estado('Compile o documento para gerar o PDF.', 'erro');
  const a = el('a', { href: urlVer(pdfAtual), download: (projeto || 'documento') + '.pdf' });
  document.body.append(a);
  a.click();
  a.remove();
}
$('pdfBaixar').onclick = baixarPdf;

function limparTudo() {
  abas = [];
  atual = '';
  docs.clear();
  arquivos = [];
  pastas = [];
  problemas = [];
  pdfAtual = null;
  visualizador.limpar();
  $('semPdf').hidden = false;
  $('nomeProjeto').textContent = 'Nenhum projeto';
  desenharArvore();
  desenharAbas();
  mostrarArea('vazio');
  mostrarProblemas();
  $('log').textContent = '';
}

async function abrirProjeto(nome, manterAbas = false) {
  atrasoSalvar.cancelar();
  if (projeto && projeto !== nome && !(await salvar(false))) return;
  const abasAntes = manterAbas ? [...abas] : [];
  const atualAntes = atual;
  limparTudo();
  projeto = nome;
  memoria.gravar('projeto', nome);
  $('nomeProjeto').textContent = nome;
  document.title = nome + ' — Editor LaTeX';
  pastasFechadas.clear();
  for (const p of memoria.ler('fechadas.' + nome, [])) pastasFechadas.add(p);
  await carregarArvore();
  const guardadas = manterAbas ? abasAntes : memoria.ler('abas.' + nome, []);
  for (const c of guardadas) if (arquivos.some((a) => a.caminho === c)) abas.push(c);
  const alvo = (manterAbas ? atualAntes : memoria.ler('ativa.' + nome, null)) || config.principal;
  if (alvo && arquivos.some((a) => a.caminho === alvo)) await abrir(alvo);
  else if (abas.length) await abrir(abas[0]);
  else mostrarArea('vazio');
  const pdf = config.principal && config.principal.replace(/\.tex$/, '.pdf');
  if (pdf && arquivos.some((a) => a.caminho === pdf)) mostrarPdf(pdf);
  atualizarIndice();
  estado('Projeto "' + nome + '" aberto.');
}

async function carregarArvore() {
  const r = await api('arvore', { params: { projeto } });
  arquivos = r.arquivos;
  pastas = r.pastas;
  config = r.config;
  desenharArvore();
  atualizarStatus();
}

async function mudarConfig(novos) {
  if (!projeto) return;
  config = await api('config', { corpo: { projeto, ...novos } });
  desenharArvore();
  atualizarStatus();
  estado('Configuração do projeto salva.', 'ok');
  if (pref.auto !== 'manual' && ('motor' in novos || 'bibliografia' in novos)) compilar();
}

/* ================================================================ árvore de arquivos */

function montarArvore() {
  const raiz = { nome: '', caminho: '', filhos: new Map(), pasta: true };
  const garantir = (caminho) => {
    let no = raiz;
    let acumulado = '';
    for (const parte of caminho.split('/').filter(Boolean)) {
      acumulado = juntar(acumulado, parte);
      if (!no.filhos.has(parte)) no.filhos.set(parte, { nome: parte, caminho: acumulado, filhos: new Map(), pasta: true });
      no = no.filhos.get(parte);
    }
    return no;
  };
  for (const p of pastas) garantir(p);
  for (const a of arquivos) {
    const pai = garantir(pastaDe(a.caminho));
    pai.filhos.set(nomeBase(a.caminho), { nome: nomeBase(a.caminho), caminho: a.caminho, pasta: false, info: a });
  }
  return raiz;
}

function iconeArquivo(c) {
  const e = extensao(c);
  if (['tex', 'sty', 'cls', 'tikz'].includes(e)) return ['tex', ICONES.tex];
  if (e === 'bib') return ['bib', ICONES.bib];
  if (e === 'pdf') return ['img', ICONES.pdf];
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'eps'].includes(e)) return ['img', ICONES.img];
  return ['', ICONES.arquivo];
}

function desenharArvore() {
  const raiz = montarArvore();
  const lista = $('arvore');
  lista.replaceChildren();
  const desenhar = (no, ul, nivel) => {
    const filhos = [...no.filhos.values()].sort((a, b) => (b.pasta - a.pasta) || a.nome.localeCompare(b.nome, 'pt-BR'));
    for (const f of filhos) {
      const li = el('li', { role: 'treeitem' });
      const linha = el('div', { class: 'no', draggable: 'true', title: f.caminho, dataset: { caminho: f.caminho, pasta: f.pasta ? '1' : '' } });
      linha.style.paddingLeft = 6 + nivel * 14 + 'px';
      if (f.pasta) {
        const fechada = pastasFechadas.has(f.caminho);
        linha.classList.toggle('fechada', fechada);
        linha.append(svg(ICONES.seta, '0 0 12 12'), svg(ICONES.pasta), el('span', { class: 'nome' }, f.nome));
        linha.firstChild.classList.add('seta');
        linha.children[1].classList.add('tipo');
        linha.onclick = () => {
          if (pastasFechadas.has(f.caminho)) pastasFechadas.delete(f.caminho); else pastasFechadas.add(f.caminho);
          memoria.gravar('fechadas.' + projeto, [...pastasFechadas]);
          desenharArvore();
        };
        li.append(linha);
        if (!fechada) {
          const sub = el('ul', { role: 'group' });
          desenhar(f, sub, nivel + 1);
          li.append(sub);
        }
      } else {
        const [classe, icone] = iconeArquivo(f.caminho);
        const i = svg(icone);
        i.classList.add('tipo');
        if (classe) i.classList.add(classe);
        linha.append(el('span', { style: 'width:10px;flex:none' }), i, el('span', { class: 'nome' }, f.nome));
        if (f.caminho === config.principal) linha.append(el('span', { class: 'principal', title: 'Arquivo principal' }, 'principal'));
        if (sujo(f.caminho)) linha.append(el('span', { class: 'sujo', title: 'Alterações ainda não salvas' }));
        linha.classList.toggle('ativo', f.caminho === atual);
        linha.onclick = () => abrir(f.caminho).catch(falhou);
        li.append(linha);
      }
      linha.addEventListener('contextmenu', (e) => { e.preventDefault(); menuDoItem(f, e.clientX, e.clientY); });
      ul.append(li);
    }
  };
  desenhar(raiz, lista, 0);
  if (!arquivos.length && !pastas.length && projeto) lista.append(el('li', { class: 'dica' }, 'Projeto vazio.'));
}

function menuDoItem(f, x, y) {
  const itens = [];
  if (!f.pasta) {
    itens.push({ titulo: 'Abrir', acao: () => abrir(f.caminho).catch(falhou) });
    if (f.caminho.endsWith('.tex') && f.caminho !== config.principal) {
      itens.push({ titulo: 'Definir como arquivo principal', acao: () => mudarConfig({ principal: f.caminho }).catch(falhou) });
    }
  } else {
    itens.push({ titulo: 'Novo arquivo aqui…', acao: () => novoArquivo(f.caminho).catch(falhou) });
    itens.push({ titulo: 'Nova pasta aqui…', acao: () => novaPasta(f.caminho).catch(falhou) });
    itens.push({ titulo: 'Enviar arquivos para cá…', acao: () => escolherEnvio(f.caminho) });
  }
  itens.push('-');
  itens.push({ titulo: 'Renomear ou mover…', acao: () => renomearItem(f.caminho).catch(falhou) });
  itens.push({ titulo: 'Excluir…', acao: () => excluirItem(f.caminho, f.pasta).catch(falhou) });
  abrirMenuEm(itens, x, y);
}
$('arvore').addEventListener('contextmenu', (e) => {
  if (e.target.closest('.no')) return;
  e.preventDefault();
  abrirMenuEm([{ titulo: 'Novo arquivo…', acao: () => novoArquivo('').catch(falhou) },
    { titulo: 'Nova pasta…', acao: () => novaPasta('').catch(falhou) },
    { titulo: 'Enviar arquivos…', acao: () => escolherEnvio('') }], e.clientX, e.clientY);
});

// arrastar e soltar: mover itens dentro do projeto ou enviar arquivos do computador
let arrastado = null;
$('arvore').addEventListener('dragstart', (e) => {
  const no = e.target.closest('.no');
  if (!no) return;
  arrastado = no.dataset.caminho;
  e.dataTransfer.setData('text/plain', arrastado);
  e.dataTransfer.effectAllowed = 'move';
});
const pastaAlvo = (e) => {
  const no = e.target.closest('.no');
  if (!no) return '';
  return no.dataset.pasta ? no.dataset.caminho : pastaDe(no.dataset.caminho);
};
$('lateral').addEventListener('dragover', (e) => {
  if (!e.target.closest('#painel-arquivos')) return;
  e.preventDefault();
  for (const n of $('arvore').querySelectorAll('.arrastando-sobre')) n.classList.remove('arrastando-sobre');
  const alvo = pastaAlvo(e);
  const no = alvo && $('arvore').querySelector('.no[data-caminho="' + CSS.escape(alvo) + '"]');
  if (no) no.classList.add('arrastando-sobre');
  $('arvore').classList.toggle('solto-raiz', !alvo);
});
$('lateral').addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !$('lateral').contains(e.relatedTarget)) {
    $('arvore').classList.remove('solto-raiz');
    for (const n of $('arvore').querySelectorAll('.arrastando-sobre')) n.classList.remove('arrastando-sobre');
  }
});
$('lateral').addEventListener('drop', async (e) => {
  if (!e.target.closest('#painel-arquivos')) return;
  e.preventDefault();
  $('arvore').classList.remove('solto-raiz');
  for (const n of $('arvore').querySelectorAll('.arrastando-sobre')) n.classList.remove('arrastando-sobre');
  const destino = pastaAlvo(e);
  try {
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      await enviarArquivos(e.dataTransfer.files, destino);
    } else if (arrastado) {
      const novo = juntar(destino, nomeBase(arrastado));
      if (novo !== arrastado && !novo.startsWith(arrastado + '/')) await moverItem(arrastado, novo);
    }
  } catch (err) { falhou(err); }
  arrastado = null;
});

async function novoArquivo(pasta = '') {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  const r = await formulario('Novo arquivo', [{ id: 'nome', rotulo: 'Nome do arquivo', obrigatorio: true, valor: '',
    dica: 'capitulo1.tex', ajuda: 'Sem extensão, o arquivo vira .tex. Use "pasta/nome.tex" para criar dentro de uma pasta.' }], 'Criar');
  if (!r || !r.nome) return;
  let caminho = juntar(pasta, r.nome.replace(/^\/+/, ''));
  if (!/\.[a-z0-9]+$/i.test(caminho)) caminho += '.tex';
  await api('novo', { corpo: { projeto, caminho, conteudo: caminho.endsWith('.tex') ? '% ' + nomeBase(caminho) + '\n' : '' } });
  await carregarArvore();
  await abrir(caminho);
  if (caminho.endsWith('.tex') && config.principal && caminho !== config.principal) {
    const rel = caminho.replace(/\.tex$/, '');
    estado('Inclua no documento principal com \\input{' + rel + '}.');
  }
}
async function novaPasta(pasta = '') {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  const r = await formulario('Nova pasta', [{ id: 'nome', rotulo: 'Nome da pasta', obrigatorio: true, dica: 'figuras' }], 'Criar');
  if (!r || !r.nome) return;
  await api('pasta', { corpo: { projeto, caminho: juntar(pasta, r.nome) } });
  await carregarArvore();
}
async function renomearItem(caminho) {
  const r = await formulario('Renomear ou mover', [{ id: 'novo', rotulo: 'Novo caminho', valor: caminho, obrigatorio: true,
    ajuda: 'Para mover, mude a pasta: "figuras/grafico.png". Você também pode arrastar na árvore.' }], 'Renomear');
  if (!r || r.novo === caminho) return;
  await moverItem(caminho, r.novo);
}
async function moverItem(de, para) {
  await salvar(false);
  await api('mover', { corpo: { projeto, de, para } });
  const renomear = (c) => c === de ? para : c.startsWith(de + '/') ? para + c.slice(de.length) : c;
  for (const [c, d] of [...docs]) { docs.delete(c); docs.set(renomear(c), d); }
  abas = abas.map(renomear);
  atual = renomear(atual);
  await carregarArvore();
  desenharAbas();
  estado('Movido para ' + para + '.', 'ok');
}
async function excluirItem(caminho, ehPasta) {
  const ok = await confirmar('Excluir ' + (ehPasta ? 'pasta' : 'arquivo'),
    '"' + caminho + '" vai para a lixeira do projeto (pasta .lixeira dentro do projeto).', 'Excluir');
  if (!ok) return;
  await api('excluir', { corpo: { projeto, caminho } });
  for (const c of [...abas]) if (c === caminho || c.startsWith(caminho + '/')) fecharAba(c, true);
  for (const c of [...docs.keys()]) if (c === caminho || c.startsWith(caminho + '/')) docs.delete(c);
  await carregarArvore();
}

let destinoEnvio = '';
function escolherEnvio(pasta) {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  destinoEnvio = pasta;
  $('envio').click();
}
for (const tipo of ['dragover', 'drop']) {
  document.addEventListener(tipo, (e) => { if (!e.defaultPrevented && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
}
$('envio').onchange = async () => {
  try { await enviarArquivos($('envio').files, destinoEnvio); } catch (e) { falhou(e); }
  $('envio').value = '';
};
async function enviarArquivos(lista, pasta) {
  let n = 0;
  for (const f of lista) {
    if (f.size > 25e6) throw new Error(f.name + ' passa de 25 MB.');
    const base64 = await new Promise((ok, erro) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(String(leitor.result).split(',')[1] || '');
      leitor.onerror = () => erro(new Error('Não foi possível ler ' + f.name + '.'));
      leitor.readAsDataURL(f);
    });
    const caminho = juntar(pasta, f.name);
    try {
      await api('enviar', { corpo: { projeto, caminho, base64 } });
    } catch (e) {
      if (!/Já existe/.test(e.message)) throw e;
      if (!(await confirmar('Substituir arquivo', 'Já existe "' + caminho + '". Substituir pelo arquivo enviado?', 'Substituir'))) continue;
      await api('enviar', { corpo: { projeto, caminho, base64, substituir: true } });
      docs.delete(caminho);
    }
    n++;
  }
  await carregarArvore();
  atualizarIndice();
  if (n) estado(n === 1 ? 'Arquivo enviado.' : n + ' arquivos enviados.', 'ok');
}

/* ================================================================ abas e documentos */

const sujo = (c) => { const d = docs.get(c); return !!d && !d.doc.isClean(d.salvo); };
const urlVer = (c) => Backend.url(projeto, c);

function desenharAbas() {
  $('abas').replaceChildren(...abas.map((c) => {
    const fechar = el('button', { class: 'fechar', title: 'Fechar', 'aria-label': 'Fechar ' + nomeBase(c),
      onclick: (e) => { e.stopPropagation(); fecharAba(c); } }, svg(ICONES.fechar, '0 0 10 10'));
    const aba = el('div', { class: 'aba' + (c === atual ? ' ativa' : '') + (sujo(c) ? ' suja' : ''), role: 'tab', title: c,
      'aria-selected': String(c === atual), onclick: () => abrir(c).catch(falhou),
      onauxclick: (e) => { if (e.button === 1) fecharAba(c); } }, nomeBase(c), fechar);
    return aba;
  }));
  const ativa = $('abas').querySelector('.ativa');
  if (ativa) ativa.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  memoria.gravar('abas.' + projeto, abas);
}

function fecharAba(c, semSalvar = false) {
  if (!semSalvar && sujo(c)) salvar(false);
  const i = abas.indexOf(c);
  if (i < 0) return;
  abas.splice(i, 1);
  if (c === atual) {
    atual = '';
    const prox = abas[Math.min(i, abas.length - 1)];
    if (prox) abrir(prox).catch(falhou);
    else { mostrarArea('vazio'); cm.swapDoc(CodeMirror.Doc('', 'stex')); cm.setOption('readOnly', 'nocursor'); desenharArvore(); }
  }
  desenharAbas();
}

function mostrarArea(qual) {
  $('areaEditor').hidden = qual !== 'editor';
  $('areaImagem').hidden = qual !== 'imagem';
  $('areaDiff').hidden = qual !== 'diff';
  $('vazio').hidden = qual !== 'vazio';
  $('barra').hidden = qual !== 'editor';
  if (qual === 'editor') cm.refresh();
}

function modoDe(c) {
  return ['tex', 'sty', 'cls', 'bib', 'tikz', 'ltx', 'dtx', 'bbx', 'cbx', 'cfg', 'def'].includes(extensao(c)) ? 'stex' : 'text/plain';
}

async function abrir(caminho, linha) {
  const item = arquivos.find((a) => a.caminho === caminho);
  if (!item) throw new Error('Arquivo não encontrado: ' + caminho);
  if (!item.texto) {
    if (extensao(caminho) === 'pdf') { window.open(urlVer(caminho), '_blank'); return; }
    if (!ehImagem(caminho)) { estado('Este tipo de arquivo não tem visualização aqui.', 'erro'); return; }
  }
  fecharDiff();
  if (!abas.includes(caminho)) {
    const i = abas.indexOf(atual);
    abas.splice(i >= 0 ? i + 1 : abas.length, 0, caminho);
  }
  atual = caminho;
  memoria.gravar('ativa.' + projeto, caminho);
  if (!item.texto) {
    $('imagem').src = urlVer(caminho);
    $('imagem').alt = caminho;
    mostrarArea('imagem');
  } else {
    if (!docs.has(caminho)) {
      const dono = projeto;
      const { conteudo } = await api('arquivo', { params: { projeto, caminho } });
      if (dono !== projeto) return;
      if (!docs.has(caminho)) {
        const doc = CodeMirror.Doc(conteudo, modoDe(caminho));
        docs.set(caminho, { doc, salvo: doc.changeGeneration() });
      }
    }
    if (atual !== caminho) return;
    mostrarArea('editor');
    cm.swapDoc(docs.get(caminho).doc);
    cm.setOption('readOnly', false);
    if (linha) irPara(linha);
    cm.focus();
  }
  desenharAbas();
  desenharArvore();
  montarEstrutura();
  atualizarPalavras();
  atualizarStatus();
  if (!$('painel-historico').hidden) carregarHistorico();
}

function irPara(linha, coluna = 0) {
  const n = Math.max(0, Math.min(cm.lastLine(), linha - 1));
  cm.setCursor({ line: n, ch: coluna });
  cm.scrollIntoView({ line: n, ch: coluna }, Math.round(cm.getScrollInfo().clientHeight / 3));
  cm.addLineClass(n, 'background', 'linha-destaque');
  setTimeout(() => cm.removeLineClass(n, 'background', 'linha-destaque'), 1600);
  cm.focus();
}

let salvando = Promise.resolve(true);
function salvar(manual) {
  salvando = salvando.then(() => salvarAgora(manual));
  return salvando;
}
async function salvarAgora(manual) {
  const dono = projeto;
  const pendentes = [...docs.keys()].filter(sujo);
  try {
    for (const caminho of pendentes) {
      const d = docs.get(caminho);
      if (!d) continue;
      const geracao = d.doc.changeGeneration();
      await api('salvar', { corpo: { projeto: dono, caminho, conteudo: d.doc.getValue() } });
      d.salvo = geracao;
    }
  } catch (e) {
    falhou(e);
    return false;
  }
  if (pendentes.length) {
    desenharAbas();
    desenharArvore();
    if (pendentes.some((c) => /\.(bib|tex)$/.test(c))) atualizarIndice();
  }
  if (manual) {
    estado('Salvo.', 'ok');
    if (pref.auto === 'salvar') compilar();
  }
  return true;
}

const atrasoSalvar = atrasar(() => salvar(false), 1200);
const atrasoCompilar = atrasar(() => compilar(), 2200);
const atrasoEstrutura = atrasar(() => { montarEstrutura(); atualizarPalavras(); }, 400);
let ultimaGeracaoAbas = '';
cm.on('changes', () => {
  if (cm.getOption('readOnly')) return;
  atrasoSalvar();
  atrasoEstrutura();
  if (pref.auto === 'digitar') atrasoCompilar();
  if ($('tikzAuto').checked && !$('aba-tikz').hidden && trechoTikz()) atrasoTikz();
  const marca = abas.map((c) => c + sujo(c)).join('|');
  if (marca !== ultimaGeracaoAbas) { ultimaGeracaoAbas = marca; desenharAbas(); desenharArvore(); }
});
addEventListener('beforeunload', (e) => {
  if ([...docs.keys()].some(sujo)) { salvar(false); e.preventDefault(); e.returnValue = ''; }
});

/* ================================================================ estrutura */

function montarEstrutura() {
  const lista = $('estrutura');
  lista.replaceChildren();
  if (!podeEditar()) return;
  const NIVEL = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, frame: 3 };
  const itens = [];
  cm.eachLine((h) => {
    const t = h.text;
    const m = t.match(/^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?(?:\[[^\]]*\])?\{(.*?)\}?\s*(%.*)?$/) ||
      t.match(/^\s*\\begin\{(frame)\}(?:<[^>]*>)?(?:\[[^\]]*\])?\{(.*?)\}/) || t.match(/^\s*\\(frame)title\{(.*?)\}/);
    if (m) itens.push({ tipo: m[1], titulo: m[2].replace(/[{}]/g, '') || '(sem título)', linha: cm.getLineNumber(h) });
  });
  const minimo = Math.min(...itens.map((i) => NIVEL[i.tipo]), 9);
  for (const it of itens) {
    const li = el('li', { title: it.titulo, dataset: { linha: it.linha }, onclick: () => irPara(it.linha + 1) }, it.titulo);
    li.style.paddingLeft = 6 + (NIVEL[it.tipo] - minimo) * 12 + 'px';
    lista.append(li);
  }
  if (!itens.length) lista.append(el('li', { class: 'dica', style: 'cursor:default' }, 'Sem seções neste arquivo.'));
  marcarEstrutura();
}
function marcarEstrutura() {
  const linha = cm.getCursor().line;
  let atualLi = null;
  for (const li of $('estrutura').children) {
    li.classList.remove('atual');
    if (li.dataset.linha !== undefined && Number(li.dataset.linha) <= linha) atualLi = li;
  }
  if (atualLi) atualLi.classList.add('atual');
}

/* ================================================================ compilação, problemas e PDF */

const visualizador = new VisualizadorPDF($('pdf'), {
  aoClicar: (pagina, x, y) => syncParaCodigo(pagina, x, y),
  aoMudar: (e) => {
    $('pdfPagina').textContent = e.total ? 'Página ' + e.pagina + ' de ' + e.total : '';
    const v = typeof e.modo === 'string' ? e.modo : String(e.modo);
    const opcao = [...$('pdfZoom').options].find((o) => o.value === v);
    if (opcao) $('pdfZoom').value = v;
    else { const c = $('pdfZoom').querySelector('[value=custom]'); c.textContent = Math.round(e.escala * 100) + '%'; c.hidden = false; $('pdfZoom').value = 'custom'; }
  }
});
$('pdfZoom').onchange = (e) => { if (e.target.value !== 'custom') visualizador.zoom(isNaN(+e.target.value) ? e.target.value : +e.target.value); };
$('pdfMais').onclick = () => visualizador.zoom(visualizador.escala * 1.15);
$('pdfMenos').onclick = () => visualizador.zoom(visualizador.escala / 1.15);

async function mostrarPdf(caminho) {
  pdfAtual = caminho;
  $('semPdf').hidden = true;
  try {
    await visualizador.carregar(urlVer(caminho));
  } catch (e) {
    $('semPdf').hidden = false;
    estado('Não foi possível exibir o PDF: ' + e.message, 'erro');
  }
}

function abaSaida(nome) {
  for (const b of $('saidaAbas').querySelectorAll('button')) b.classList.toggle('ativa', b.dataset.aba === nome);
  for (const n of ['pdf', 'problemas', 'log', 'tikz']) $('aba-' + n).hidden = n !== nome;
  $('pdfBarra').hidden = nome !== 'pdf';
  if (nome === 'pdf') visualizador.aplicarEscala(false);
}
for (const b of $('saidaAbas').querySelectorAll('button')) b.onclick = () => abaSaida(b.dataset.aba);

function mostrarProblemas() {
  const ver = { erro: $('verErros').checked, aviso: $('verAvisos').checked, caixa: $('verCaixas').checked };
  const filtrados = problemas.filter((p) => ver[p.tipo]);
  const erros = problemas.filter((p) => p.tipo === 'erro').length;
  const avisos = problemas.filter((p) => p.tipo === 'aviso').length;
  $('contagem').hidden = !(erros || avisos);
  $('contagem').textContent = erros || avisos;
  $('contagem').classList.toggle('so-avisos', !erros);
  $('stProblemas').hidden = !(erros || avisos);
  $('stProblemas').textContent = [erros && erros + (erros === 1 ? ' erro' : ' erros'), avisos && avisos + (avisos === 1 ? ' aviso' : ' avisos')].filter(Boolean).join(', ');
  $('stProblemas').classList.toggle('tem-erro', !!erros);
  $('problemas').replaceChildren(...filtrados.map((p) => {
    const arquivo = p.arquivo || (p.linha ? config.principal : null);
    const onde = [arquivo, p.linha ? 'linha ' + p.linha : ''].filter(Boolean).join(', ');
    const li = el('li', { class: p.tipo, tabindex: 0 }, traduzirProblema(p.texto), onde ? el('span', { class: 'onde' }, onde) : '',
      p.tipo === 'erro' && p.detalhe ? el('pre', {}, p.detalhe) : '');
    li.onclick = () => {
      if (arquivo && p.linha && arquivos.some((a) => a.caminho === arquivo)) abrir(arquivo, p.linha).catch(falhou);
    };
    li.onkeydown = (e) => { if (e.key === 'Enter') li.onclick(); };
    return li;
  }));
  if (!filtrados.length) $('problemas').append(el('li', { class: 'nenhum' }, problemas.length ? 'Nada com os filtros marcados.' : 'Nenhum problema na última compilação.'));
  cm.performLint();
}
for (const id of ['verErros', 'verAvisos', 'verCaixas']) $(id).onchange = () => { if (id === 'verCaixas') definir('verCaixas', $(id).checked); mostrarProblemas(); };
$('stProblemas').onclick = () => abaSaida('problemas');

const DICAS_ERRO = [
  [/Undefined control sequence/, 'Comando desconhecido. Confira a grafia ou carregue o pacote que o define.'],
  [/Missing \$ inserted/, 'Símbolo matemático fora de fórmula: coloque-o entre $ … $.'],
  [/File `([^']+)' not found/, 'Arquivo não encontrado: $1. Confira o nome ou instale o pacote.'],
  [/Environment (\S+) undefined/, 'Ambiente $1 desconhecido. Falta carregar um pacote ou definir com \\newtheorem?'],
  [/Missing \} inserted|Extra \}|Too many \}'s/, 'Chaves desbalanceadas: alguma { ou } sobrando ou faltando.'],
  [/\\begin\{(\S+)\} on input line (\d+) ended by \\end\{(\S+)\}/, '\\begin{$1} (linha $2) foi fechado com \\end{$3}.'],
  [/Citation [`'](\S+)' on page \d+ undefined/, 'Citação "$1" não encontrada no .bib.'],
  [/Reference [`'](\S+)' on page \d+ undefined/, 'Referência "$1" não encontrada: falta um \\label{$1}?'],
  [/There were undefined references/, 'Há referências sem rótulo correspondente.'],
  [/Misplaced alignment tab character &/, 'O & só pode ser usado em tabelas e equações alinhadas.'],
  [/Emergency stop/, 'O LaTeX parou: veja o primeiro erro da lista.']
];
function traduzirProblema(texto) {
  for (const [re, dica] of DICAS_ERRO) {
    const m = texto.match(re);
    if (m) return el('span', {}, dica.replace(/\$(\d)/g, (_, i) => m[+i] || ''), el('span', { class: 'onde' }, texto));
  }
  return texto;
}

async function compilar() {
  if (!projeto || !config.principal) return estado('Este projeto não tem um arquivo .tex principal.', 'erro');
  if (!motores.length) return estado('Instale um compilador LaTeX para gerar o PDF.', 'erro');
  if (compilando) { compilarDepois = true; return; }
  compilando = true;
  atrasoCompilar.cancelar();
  $('btnCompilar').disabled = true;
  $('btnCompilar').classList.add('ocupado');
  $('btnParar').hidden = false;
  const dono = projeto;
  const inicio = Date.now();
  const lento = setTimeout(() => estado('Compilando… Na primeira vez o MiKTeX pode baixar pacotes; isso leva alguns minutos.', 'trabalhando'), 6000);
  try {
    if (!(await salvar(false))) return;
    estado('Compilando com ' + nomeMotor(config.motor) + '…', 'trabalhando');
    const r = await api('compilar', { corpo: { projeto: dono } });
    if (dono !== projeto) return;
    problemas = r.problemas;
    $('log').textContent = r.log + (r.saida && r.motor !== 'tectonic' ? '\n\n——— saída do terminal ———\n' + r.saida : '');
    mostrarProblemas();
    await carregarArvore();
    if (r.pdf && r.novo) await mostrarPdf(r.pdf);
    const erros = problemas.filter((p) => p.tipo === 'erro').length;
    const s = ((Date.now() - inicio) / 1000).toFixed(1).replace('.', ',');
    if (r.ok) {
      estado('Compilado com ' + nomeMotor(r.motor) + ' em ' + s + ' s' + (r.paginas ? ' (' + r.paginas + (r.paginas === 1 ? ' página)' : ' páginas)') : '') + '.', 'ok');
      if (!$('aba-problemas').hidden && !erros) abaSaida('pdf');
    } else {
      estado(erros ? 'A compilação encontrou ' + erros + (erros === 1 ? ' erro.' : ' erros.') + (r.novo ? ' O PDF foi gerado mesmo assim.' : '') : 'A compilação falhou.', 'erro');
      if (!r.novo) abaSaida('problemas');
    }
  } catch (e) {
    falhou(e);
  } finally {
    clearTimeout(lento);
    compilando = false;
    $('btnCompilar').disabled = false;
    $('btnCompilar').classList.remove('ocupado');
    $('btnParar').hidden = true;
    if (compilarDepois) { compilarDepois = false; compilar(); }
  }
}
const nomeMotor = (m) => ({ pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX', tectonic: 'Tectonic' })[m] || m;

async function pararCompilacao() {
  compilarDepois = false;
  await api('parar', { corpo: {} });
  estado('Compilação interrompida.', 'erro');
}
async function limparAuxiliares(depoisCompilar) {
  if (!projeto) return;
  const r = await api('limpar', { corpo: { projeto } });
  estado(r.removidos + ' arquivos auxiliares removidos.', 'ok');
  if (depoisCompilar) compilar();
}
$('btnCompilar').onclick = () => compilar();
$('btnCompilarMais').onclick = (e) => {
  if (menuAberto === e.currentTarget) return fecharMenus();
  abrirMenu(MENU_COMPILAR, e.currentTarget, 'direita');
};
$('btnParar').onclick = () => pararCompilacao().catch(falhou);
$('stMotor').onclick = (e) => abrirMenu(['motor_pdflatex', 'motor_xelatex', 'motor_lualatex'], e.currentTarget, 'direita');
$('stAuto').onclick = (e) => abrirMenu(['auto_manual', 'auto_salvar', 'auto_digitar'], e.currentTarget, 'direita');
$('btnConfig').onclick = () => abrirConfig();

/* ================================================================ SyncTeX */

async function syncParaPdf() {
  if (!podeEditar() || !pdfAtual) return estado('Compile o documento para usar a sincronização.', 'erro');
  const pos = cm.getCursor();
  try {
    const r = await api('sync-pdf', { corpo: { projeto, arquivo: atual, linha: pos.line + 1, coluna: pos.ch } });
    if (pref.layout === 'editor') definir('layout', 'ambos');
    abaSaida('pdf');
    visualizador.destacar(r.caixas);
  } catch (e) { falhou(e); }
}
async function syncParaCodigo(pagina, x, y) {
  try {
    const r = await api('sync-codigo', { corpo: { projeto, pagina, x, y } });
    if (!arquivos.some((a) => a.caminho === r.arquivo)) throw new Error('O trecho vem de ' + r.arquivo + ', que não está no projeto.');
    if (pref.layout === 'pdf') definir('layout', 'ambos');
    await abrir(r.arquivo, r.linha);
  } catch (e) { falhou(e); }
}
function syncDoCentro() {
  const c = visualizador.centro();
  if (!c) return estado('Compile o documento para usar a sincronização.', 'erro');
  syncParaCodigo(c.pagina, c.x, c.y);
}
$('syncParaPdf').onclick = () => syncParaPdf();
$('syncParaCodigo').onclick = () => syncDoCentro();

/* ================================================================ prévia TikZ */

const visualizadorTikz = new VisualizadorPDF($('tikzPdf'), { modo: 'pagina' });

function trechoTikz() {
  if (!podeEditar()) return null;
  const pos = cm.getCursor();
  let inicio = -1;
  for (let i = pos.line; i >= Math.max(0, pos.line - 400); i--) {
    const l = cm.getLine(i);
    if (i < pos.line && /\\end\{tikzpicture\}/.test(l)) break;
    if (/\\begin\{tikzpicture\}/.test(l)) { inicio = i; break; }
  }
  if (inicio < 0) return null;
  for (let i = inicio; i <= Math.min(cm.lastLine(), inicio + 1500); i++) {
    if (/\\end\{tikzpicture\}/.test(cm.getLine(i))) {
      if (i < pos.line) return null;
      const de = cm.getLine(inicio).indexOf('\\begin{tikzpicture}');
      const ate = cm.getLine(i).indexOf('\\end{tikzpicture}') + '\\end{tikzpicture}'.length;
      return { codigo: cm.getRange(CodeMirror.Pos(inicio, de), CodeMirror.Pos(i, ate)), linha: inicio + 1 };
    }
  }
  return null;
}

let tikzOcupado = false;
async function previaTikz(mostrar) {
  if (mostrar) { if (pref.layout === 'editor') definir('layout', 'ambos'); abaSaida('tikz'); }
  const t = trechoTikz();
  if (!t) {
    if (mostrar) { $('tikzInfo').textContent = 'Coloque o cursor dentro de um \\begin{tikzpicture} … \\end{tikzpicture}.'; $('tikzInfo').className = 'dica erro'; }
    return;
  }
  if (tikzOcupado) { atrasoTikz(); return; }
  tikzOcupado = true;
  $('tikzInfo').textContent = 'Compilando a figura da linha ' + t.linha + '…';
  $('tikzInfo').className = 'dica';
  try {
    const r = await api('tikz', { corpo: { projeto, codigo: t.codigo, arquivo: atual } });
    if (r.ok) {
      await visualizadorTikz.carregar(urlVer(r.pdf));
      $('tikzInfo').textContent = 'Figura da linha ' + t.linha + ' (' + nomeMotor(r.motor) + ').';
    } else {
      const p = r.problemas[0];
      $('tikzInfo').replaceChildren(el('b', {}, 'A figura tem um erro'), p ? ': ' + p.texto + (p.linha ? ' (linha ' + (t.linha + p.linha - 1) + ')' : '') : '.');
      $('tikzInfo').className = 'dica erro';
      if (p && p.linha) $('tikzInfo').onclick = () => irPara(t.linha + p.linha - 1);
    }
  } catch (e) {
    $('tikzInfo').textContent = e.message;
    $('tikzInfo').className = 'dica erro';
  } finally { tikzOcupado = false; }
}
const atrasoTikz = atrasar(() => previaTikz(false), 1500);
$('tikzAtualizar').onclick = () => previaTikz(true);

/* ================================================================ painéis laterais */

function mostrarPainel(nome, abrirSempre = false) {
  const ativo = pref.painel === nome && pref.lateralVisivel;
  if (ativo && !abrirSempre) { definir('lateralVisivel', false); return; }
  pref.painel = nome;
  memoria.gravar('painel', nome);
  if (!pref.lateralVisivel) definir('lateralVisivel', true);
  for (const p of document.querySelectorAll('.painel')) p.hidden = p.id !== 'painel-' + nome;
  for (const b of $('atividades').children) b.classList.toggle('ativo', b.dataset.painel === nome);
  if (nome === 'busca') { $('buscaTermo').focus(); $('buscaTermo').select(); }
  if (nome === 'simbolos') $('simboloFiltro').focus();
  if (nome === 'referencias') desenharReferencias();
  if (nome === 'historico') carregarHistorico();
}
for (const b of $('atividades').children) b.onclick = () => mostrarPainel(b.dataset.painel);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cmd]');
  if (b) executar(b.dataset.cmd);
});

// busca no projeto
const atrasoBusca = atrasar(buscarNoProjeto, 300);
$('buscaTermo').oninput = atrasoBusca;
$('buscaMaiusculas').onchange = buscarNoProjeto;
$('buscaRegex').onchange = buscarNoProjeto;
async function buscarNoProjeto() {
  const termo = $('buscaTermo').value;
  if (!projeto || !termo) { $('buscaResultados').replaceChildren(); $('buscaResumo').textContent = ''; return; }
  try {
    await salvar(false);
    const { resultados } = await api('buscar', { params: { projeto, termo, maiusculas: $('buscaMaiusculas').checked ? 1 : 0, regex: $('buscaRegex').checked ? 1 : 0 } });
    const grupos = new Map();
    for (const r of resultados) { if (!grupos.has(r.arquivo)) grupos.set(r.arquivo, []); grupos.get(r.arquivo).push(r); }
    $('buscaResumo').textContent = resultados.length ? resultados.length + (resultados.length >= 1000 ? '+' : '') + (resultados.length === 1 ? ' ocorrência em ' : ' ocorrências em ') + grupos.size + (grupos.size === 1 ? ' arquivo.' : ' arquivos.') : 'Nada encontrado.';
    const itens = [];
    for (const [arq, lista] of grupos) {
      itens.push(el('li', { class: 'grupo' }, arq));
      for (const r of lista.slice(0, 200)) {
        const ini = Math.max(0, r.inicio - 30);
        itens.push(el('li', { onclick: async () => {
          await abrir(r.arquivo, r.linha);
          cm.setSelection(CodeMirror.Pos(r.linha - 1, r.inicio), CodeMirror.Pos(r.linha - 1, r.fim));
        } }, el('span', { class: 'trecho' }, el('span', { class: 'num' }, r.linha), (ini ? '…' : '') + r.texto.slice(ini, r.inicio),
          el('mark', {}, r.texto.slice(r.inicio, r.fim)), r.texto.slice(r.fim, r.fim + 60))));
      }
    }
    $('buscaResultados').replaceChildren(...itens);
  } catch (e) {
    $('buscaResumo').textContent = e.message;
  }
}

// símbolos
function desenharSimbolos() {
  const q = $('simboloFiltro').value.trim().toLowerCase();
  const blocos = [];
  for (const [cat, lista] of window.DADOS_SIMBOLOS) {
    const itens = lista.filter(([c, g, n]) => !q || c.toLowerCase().includes(q) || n.includes(q) || cat.toLowerCase().includes(q));
    if (!itens.length) continue;
    blocos.push(el('h3', {}, cat), el('div', { class: 'grade-simbolos' }, itens.map(([c, g, n]) => el('button', {
      title: n + '  ' + c, 'aria-label': n,
      onclick: () => inserirSimbolo(c)
    }, g))));
  }
  $('simbolos').replaceChildren(...blocos);
  if (!blocos.length) $('simbolos').append(el('p', { class: 'dica' }, 'Nenhum símbolo com esse nome.'));
}
function inserirSimbolo(c) {
  if (!podeEditar()) return;
  let texto = c.replace('{}', '{' + CURSOR + '}').replace('\\left( \\right)', '\\left( ' + CURSOR + ' \\right)')
    .replace(/\\left(\S+) \\right(\S+)/, '\\left$1 ' + CURSOR + ' \\right$2').replace(/^(\\\w+) (\\\w+)$/, '$1 ' + CURSOR + ' $2');
  const pos = cm.getCursor('to');
  const depois = cm.getRange(pos, CodeMirror.Pos(pos.line, pos.ch + 1));
  if (/[A-Za-z]$/.test(texto) && /[A-Za-z]/.test(depois)) texto += ' ';
  if (!estaEmFormula()) texto = '$' + texto + (texto.includes(CURSOR) ? '' : CURSOR) + '$';
  inserir(texto);
}
$('simboloFiltro').oninput = desenharSimbolos;

// referências
function desenharReferencias() {
  const q = $('refFiltro').value.trim().toLowerCase();
  const lista = indiceProjeto.referencias.filter((r) => !q || (r.chave + ' ' + r.autor + ' ' + r.titulo + ' ' + r.ano).toLowerCase().includes(q));
  $('refLista').replaceChildren(...lista.map((r) => el('li', { title: 'Inserir \\cite{' + r.chave + '}', onclick: () => citar(r.chave),
    oncontextmenu: (e) => { e.preventDefault(); abrir(r.arquivo, r.linha).catch(falhou); } },
  el('b', {}, r.chave), el('span', { class: 'sub' }, [sobrenome(r.autor), r.ano].filter(Boolean).join(', ')), el('span', { class: 'sub' }, r.titulo))));
  if (!lista.length) $('refLista').append(el('li', { class: 'dica', style: 'cursor:default' }, indiceProjeto.referencias.length ? 'Nada com esse filtro.' : 'Nenhuma referência. Crie um arquivo .bib ou use "+ DOI".'));
}
$('refFiltro').oninput = desenharReferencias;
function citar(chave) {
  if (!podeEditar()) return;
  const pos = cm.getCursor();
  const antes = cm.getLine(pos.line).slice(0, pos.ch);
  const m = antes.match(/\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/);
  if (m) inserir((m[1] && !m[1].endsWith(',') ? ',' : '') + chave);
  else inserir('\\cite{' + chave + '}');
}
async function adicionarDoi() {
  if (!projeto) return estado('Abra um projeto primeiro.', 'erro');
  const bibs = arquivos.filter((a) => a.caminho.endsWith('.bib')).map((a) => a.caminho);
  const r = await formulario('Adicionar referência pelo DOI', [
    { id: 'doi', rotulo: 'DOI', obrigatorio: true, dica: '10.2307/2369611', ajuda: 'Também aceita o link completo (https://doi.org/…). Precisa de internet.' },
    { id: 'bib', rotulo: 'Guardar em', tipo: 'select', valor: bibs[0] || 'referencias.bib',
      opcoes: (bibs.length ? bibs : ['referencias.bib']).map((b) => [b, b + (bibs.includes(b) ? '' : ' (novo)')]) }
  ], 'Buscar e adicionar');
  if (!r || !r.doi) return;
  estado('Buscando o DOI…', 'trabalhando');
  await salvar(false);
  const res = await api('doi', { corpo: { projeto, doi: r.doi, bib: r.bib } });
  docs.delete(res.arquivo);
  await carregarArvore();
  await atualizarIndice();
  mostrarPainel('referencias', true);
  estado('Referência "' + res.chave + '" adicionada em ' + res.arquivo + '.', 'ok');
  if (podeEditar() && atual.endsWith('.tex')) citar(res.chave);
}

async function atualizarIndice() {
  if (!projeto) return;
  try {
    indiceProjeto = await api('indice', { params: { projeto } });
    if (!$('painel-referencias').hidden) desenharReferencias();
  } catch (e) { /* o índice é só um auxílio */ }
}

// histórico
let mergeView = null;
let versaoAberta = null;
async function carregarHistorico() {
  $('histLista').replaceChildren();
  if (!atual || !docs.has(atual)) { $('histArquivo').textContent = 'Abra um arquivo de texto para ver as versões.'; return; }
  $('histArquivo').textContent = 'Versões de ' + atual;
  try {
    const { versoes } = await api('historico', { params: { projeto, caminho: atual } });
    $('histLista').replaceChildren(...versoes.map((v) => el('li', { class: versaoAberta === v.id ? 'atual' : '', onclick: () => abrirVersao(v).catch(falhou) },
      el('span', {}, formatarVersao(v.id)), v.rotulo ? el('span', { class: 'sub rotulo-versao' }, v.rotulo) : '',
      el('span', { class: 'sub' }, (v.tamanho / 1024).toFixed(1).replace('.', ',') + ' KB'))));
    if (!versoes.length) $('histLista').append(el('li', { class: 'dica', style: 'cursor:default' }, 'Ainda não há versões guardadas deste arquivo.'));
  } catch (e) { $('histArquivo').textContent = e.message; }
}
function formatarVersao(id) {
  const [d, h] = id.split('-');
  const data = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +h.slice(0, 2), +h.slice(2, 4), +h.slice(4, 6));
  const hoje = new Date();
  const ontem = new Date(Date.now() - 864e5);
  const hora = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (data.toDateString() === hoje.toDateString()) return 'Hoje, ' + hora;
  if (data.toDateString() === ontem.toDateString()) return 'Ontem, ' + hora;
  return data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: data.getFullYear() !== hoje.getFullYear() ? 'numeric' : undefined }) + ', ' + hora;
}
async function abrirVersao(v) {
  await salvar(false);
  const { conteudo } = await api('historico', { params: { projeto, caminho: atual, versao: v.id } });
  versaoAberta = v.id;
  const igual = conteudo === docs.get(atual).doc.getValue();
  $('diffTitulo').textContent = nomeBase(atual) + ', versão de ' + formatarVersao(v.id).toLowerCase() + (v.rotulo ? ' (' + v.rotulo + ')' : '') +
    (igual ? ': igual ao texto atual' : '');
  $('diffRestaurar').disabled = igual;
  mostrarArea('diff');
  $('diffVista').replaceChildren();
  mergeView = CodeMirror.MergeView($('diffVista'), {
    value: conteudo, orig: docs.get(atual).doc.getValue(), mode: 'stex', lineNumbers: true, readOnly: true,
    revertButtons: false, lineWrapping: true, collapseIdentical: 4, showDifferences: true, connect: null
  });
  for (const li of $('histLista').children) li.classList.toggle('atual', li.textContent.startsWith(formatarVersao(v.id)));
  $('diffRestaurar').onclick = async () => {
    if (!(await confirmar('Restaurar versão', 'O texto atual de ' + atual + ' será substituído por esta versão. O texto atual fica guardado no histórico.', 'Restaurar'))) return;
    const d = docs.get(atual);
    await api('salvar', { corpo: { projeto, caminho: atual, conteudo: d.doc.getValue(), versao: true } });
    d.doc.setValue(conteudo);
    fecharDiff();
    mostrarArea('editor');
    await salvar(false);
    carregarHistorico();
    estado('Versão restaurada. Use Ctrl+Z para desfazer.', 'ok');
  };
  $('diffRotular').onclick = async () => {
    const r = await formulario('Nome da versão', [{ id: 'rotulo', rotulo: 'Nome', valor: v.rotulo, dica: 'Ex.: enviado ao professor' }], 'Salvar nome');
    if (!r) return;
    await api('rotular', { corpo: { projeto, caminho: atual, versao: v.id, rotulo: r.rotulo } });
    v.rotulo = r.rotulo;
    carregarHistorico();
  };
}
function fecharDiff() {
  if ($('areaDiff').hidden) return;
  versaoAberta = null;
  mergeView = null;
  $('diffVista').replaceChildren();
  mostrarArea(atual && docs.has(atual) ? 'editor' : 'vazio');
  for (const li of $('histLista').children) li.classList.remove('atual');
}
$('diffFechar').onclick = () => { fecharDiff(); cm.focus(); };

/* ================================================================ prévia de fórmulas e dicas ao passar o mouse */

function macrosKatex() {
  const macros = { '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}' };
  for (const c of indiceProjeto.comandos) macros['\\' + c.nome] = c.def;
  return macros;
}

function estaEmFormula() {
  if (formulaNoCursor()) return true;
  const p = cm.getCursor();
  const l = cm.getLine(p.line);
  return (l[p.ch - 1] === '$' && l[p.ch] === '$') || /\\\($/.test(l.slice(0, p.ch)) || /\\\[\s*$/.test(l.slice(0, p.ch));
}

function formulaNoCursor() {
  if (!podeEditar()) return null;
  const pos = cm.getCursor();
  const de = Math.max(0, pos.line - 60);
  const ate = Math.min(cm.lastLine(), pos.line + 60);
  const texto = cm.getRange(CodeMirror.Pos(de, 0), CodeMirror.Pos(ate, cm.getLine(ate).length));
  const idx = cm.indexFromPos(pos) - cm.indexFromPos(CodeMirror.Pos(de, 0));
  const linhaAtual = cm.getLine(pos.line);
  if (/^\s*%/.test(linhaAtual)) return null;
  const sem = texto.replace(/(?<!\\)%[^\n]*/g, (m) => ' '.repeat(m.length));

  // ambientes de equação
  const re = /\\(begin|end)\{([a-zA-Z]+\*?)\}/g;
  const pilha = [];
  let m;
  let achado = null;
  while ((m = re.exec(sem))) {
    if (!AMBIENTES_MAT.test(m[2])) continue;
    if (m[1] === 'begin') pilha.push({ nome: m[2], ini: m.index + m[0].length });
    else {
      const b = pilha.pop();
      if (b && b.ini <= idx && idx <= m.index) { achado = { tex: sem.slice(b.ini, m.index), amb: b.nome.replace('*', '') }; break; }
    }
  }
  if (achado) {
    let tex = achado.tex;
    const amb = achado.amb;
    if (/^(align|flalign|alignat|eqnarray)$/.test(amb)) tex = '\\begin{aligned}' + tex.replace(/^\{\d+\}/, '').replace(/&\s*=\s*&/g, '&=') + '\\end{aligned}';
    else if (/^(gather|multline)$/.test(amb)) tex = '\\begin{gathered}' + tex + '\\end{gathered}';
    return { tex };
  }
  // \[ … \] e $$ … $$
  const reDisplay = /(?<!\\)\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;
  while ((m = reDisplay.exec(sem))) {
    if (m.index + 2 <= idx && idx <= m.index + m[0].length - 2 && !/\n\s*\n/.test(m[0])) return { tex: m[1] ?? m[2] };
  }
  // $ … $ e \( … \) no parágrafo
  const iniPar = Math.max(sem.lastIndexOf('\n\n', idx), 0);
  let fimPar = sem.indexOf('\n\n', idx);
  if (fimPar < 0) fimPar = sem.length;
  const par = sem.slice(iniPar, fimPar);
  const rel = idx - iniPar;
  const reMat = /\\\(([\s\S]*?)\\\)|(?<![\\$])\$(?!\$)((?:\\.|[^$\\])+?)\$/g;
  while ((m = reMat.exec(par))) {
    const abre = m[1] !== undefined ? 2 : 1;
    if (m.index + abre <= rel && rel <= m.index + m[0].length - abre) return { tex: m[1] ?? m[2] };
  }
  return null;
}

function limparFormula(tex) {
  return tex.replace(/\\label\{[^}]*\}/g, '').replace(/\\(nonumber|notag)\b/g, '').trim();
}
function mostrarPrevia() {
  const caixa = $('previaMat');
  if (!pref.previa || !podeEditar() || cm.state.completionActive || cm.somethingSelected() || !cm.hasFocus()) { esconderPrevia(); return; }
  const f = formulaNoCursor();
  const tex = f && limparFormula(f.tex);
  if (!tex) { esconderPrevia(); return; }
  try {
    caixa.innerHTML = katex.renderToString(tex, { displayMode: true, throwOnError: false, strict: 'ignore', macros: macrosKatex(), trust: false, maxSize: 20, maxExpand: 500 });
    caixa.classList.remove('erro');
  } catch (e) {
    caixa.textContent = e.message;
    caixa.classList.add('erro');
  }
  caixa.hidden = false;
  const c = cm.cursorCoords(true, 'window');
  const altura = caixa.offsetHeight;
  const area = $('areaEditor').getBoundingClientRect();
  let top = c.bottom + 10;
  if (top + altura > area.bottom - 4) top = c.top - altura - 10;
  caixa.style.top = Math.max(area.top + 4, top) + 'px';
  caixa.style.left = Math.max(area.left + 8, Math.min(c.left - 20, innerWidth - caixa.offsetWidth - 8)) + 'px';
}
function esconderPrevia() { $('previaMat').hidden = true; }
const atrasoPrevia = atrasar(mostrarPrevia, 120);
cm.on('cursorActivity', () => { atrasoPrevia(); marcarEstrutura(); atualizarStatusPosicao(); });
cm.on('blur', () => setTimeout(() => { if (!cm.hasFocus()) esconderPrevia(); }, 150));
cm.on('scroll', () => { if (!$('previaMat').hidden) atrasoPrevia(); esconderDica(); });

function alvoNoTexto(pos) {
  const linha = cm.getLine(pos.line);
  const re = /\\([a-zA-Z]*(?:cite|ref)[a-zA-Z]*|input|include|includegraphics|bibliography|addbibresource)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(linha))) {
    const ini = m.index + m[0].length - m[2].length - 1;
    if (pos.ch < ini || pos.ch > ini + m[2].length) continue;
    let acumulado = ini;
    for (const parte of m[2].split(',')) {
      if (pos.ch <= acumulado + parte.length) {
        const chave = parte.trim();
        const tipo = /cite/.test(m[1]) ? 'cite' : /ref/.test(m[1]) ? 'ref' : 'arquivo';
        return { tipo, chave, comando: m[1] };
      }
      acumulado += parte.length + 1;
    }
  }
  return null;
}
function resolverArquivo(alvo) {
  const base = pastaDe(atual);
  const opcoes = [alvo.chave, alvo.chave + '.tex', alvo.chave + '.bib'];
  for (const o of opcoes) {
    for (const c of [juntar(base, o), o]) if (arquivos.some((a) => a.caminho === c)) return c;
  }
  const img = arquivos.find((a) => a.caminho.replace(/\.[^.]+$/, '') === juntar(base, alvo.chave) || a.caminho.replace(/\.[^.]+$/, '') === alvo.chave);
  return img ? img.caminho : null;
}

const dica = $('dica');
function mostrarDica(x, y, ...conteudo) {
  dica.replaceChildren(...conteudo);
  dica.hidden = false;
  dica.style.left = Math.min(x + 12, innerWidth - dica.offsetWidth - 8) + 'px';
  dica.style.top = (y + 18 + dica.offsetHeight > innerHeight ? y - dica.offsetHeight - 10 : y + 18) + 'px';
}
function esconderDica() { dica.hidden = true; }
cm.getWrapperElement().addEventListener('mousemove', atrasar((e) => {
  if (!podeEditar()) return;
  const pos = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window');
  const alvo = alvoNoTexto(pos);
  if (!alvo || !alvo.chave) return esconderDica();
  if (alvo.tipo === 'cite') {
    const r = indiceProjeto.referencias.find((x) => x.chave === alvo.chave);
    if (r) mostrarDica(e.clientX, e.clientY, el('b', {}, r.titulo || r.chave), el('span', { class: 'sub' }, [r.autor, r.ano].filter(Boolean).join(', ')), el('span', { class: 'sub' }, r.arquivo + '. Ctrl+clique para abrir.'));
    else mostrarDica(e.clientX, e.clientY, el('b', {}, 'Referência "' + alvo.chave + '" não encontrada'), el('span', { class: 'sub' }, 'Ela não está em nenhum arquivo .bib do projeto.'));
  } else if (alvo.tipo === 'ref') {
    const r = todosRotulos().filter((x) => x.chave === alvo.chave);
    if (r.length) mostrarDica(e.clientX, e.clientY, el('b', {}, r[0].arquivo + ', linha ' + r[0].linha + (r.length > 1 ? ' (rótulo repetido ' + r.length + ' vezes)' : '')), el('span', { class: 'sub' }, r[0].contexto), el('span', { class: 'sub' }, 'Ctrl+clique para ir até lá'));
    else mostrarDica(e.clientX, e.clientY, el('b', {}, 'Rótulo "' + alvo.chave + '" não encontrado'), el('span', { class: 'sub' }, 'Falta um \\label{' + alvo.chave + '}?'));
  } else {
    const c = resolverArquivo(alvo);
    mostrarDica(e.clientX, e.clientY, el('b', {}, c || 'Arquivo não encontrado no projeto'), c ? el('span', { class: 'sub' }, 'Ctrl+clique para abrir') : '');
  }
}, 250));
cm.getWrapperElement().addEventListener('mouseleave', esconderDica);
cm.on('mousedown', (editor, e) => {
  esconderDica();
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  const pos = editor.coordsChar({ left: e.clientX, top: e.clientY }, 'window');
  const alvo = alvoNoTexto(pos);
  if (!alvo || !alvo.chave) return;
  e.preventDefault();
  if (alvo.tipo === 'ref') {
    const r = todosRotulos().find((x) => x.chave === alvo.chave);
    if (r) abrir(r.arquivo, r.linha).catch(falhou); else estado('Rótulo "' + alvo.chave + '" não encontrado.', 'erro');
  } else if (alvo.tipo === 'cite') {
    const r = indiceProjeto.referencias.find((x) => x.chave === alvo.chave);
    if (r) abrir(r.arquivo, r.linha).catch(falhou); else estado('Referência "' + alvo.chave + '" não encontrada.', 'erro');
  } else {
    const c = resolverArquivo(alvo);
    if (c) abrir(c).catch(falhou); else estado('Arquivo "' + alvo.chave + '" não encontrado no projeto.', 'erro');
  }
});

/* ================================================================ status e palavras */

function contarPalavras(texto) {
  let corpo = texto;
  const ini = corpo.indexOf('\\begin{document}');
  if (ini >= 0) corpo = corpo.slice(ini + 16);
  corpo = corpo.replace(/\\end\{document\}[\s\S]*/, '').replace(/(?<!\\)%.*$/gm, '');
  let formulas = 0;
  corpo = corpo.replace(/\\begin\{(equation|align|gather|multline|eqnarray|displaymath)\*?\}[\s\S]*?\\end\{\1\*?\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?:\\.|[^$\\])+?\$/g, () => { formulas++; return ' '; });
  corpo = corpo.replace(/\\(begin|end|label|ref|eqref|cite\w*|includegraphics|input|include|usepackage|bibliography\w*|vspace|hspace)\*?(\[[^\]]*\])?\{[^}]*\}/g, ' ')
    .replace(/\\[a-zA-Z@]+\*?/g, ' ').replace(/[{}[\]&~\\]/g, ' ');
  const palavras = corpo.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
  return { palavras: palavras.length, formulas };
}
function atualizarPalavras() {
  if (!podeEditar() || !atual.endsWith('.tex')) { $('stPalavras').textContent = ''; return; }
  const c = contarPalavras(cm.getValue());
  $('stPalavras').textContent = c.palavras.toLocaleString('pt-BR') + ' palavras';
}
async function contarProjeto() {
  if (!projeto) return;
  const linhas = [];
  let total = 0, formulas = 0;
  for (const a of arquivos.filter((x) => x.caminho.endsWith('.tex'))) {
    const texto = docs.has(a.caminho) ? docs.get(a.caminho).doc.getValue() : (await api('arquivo', { params: { projeto, caminho: a.caminho } })).conteudo;
    const c = contarPalavras(texto.includes('\\begin{document}') || a.caminho !== config.principal ? texto : '');
    total += c.palavras;
    formulas += c.formulas;
    linhas.push(a.caminho + ': ' + c.palavras.toLocaleString('pt-BR') + ' palavras, ' + c.formulas + ' fórmulas');
  }
  formulario('Contagem de palavras', [], 'Fechar', ['Total aproximado: ' + total.toLocaleString('pt-BR') + ' palavras e ' + formulas +
    ' fórmulas, sem contar comandos, comentários e preâmbulo.', ...linhas]);
}
$('stPalavras').onclick = () => contarProjeto().catch(falhou);
function atualizarStatusPosicao() {
  if (!podeEditar()) { $('stPosicao').textContent = ''; return; }
  const p = cm.getCursor();
  const sel = cm.getSelection();
  $('stPosicao').textContent = 'Ln ' + (p.line + 1) + ', Col ' + (p.ch + 1) + (sel ? ' (' + sel.length + ' selecionados)' : '');
}
function atualizarStatus() {
  $('stMotor').textContent = nomeMotor(config.motor);
  atualizarStatusPosicao();
}

/* ================================================================ configurações */

function abrirConfig() {
  const texs = arquivos.filter((a) => a.caminho.endsWith('.tex')).map((a) => a.caminho);
  $('cfgPrincipal').replaceChildren(...texs.map((t) => el('option', { value: t }, t)));
  $('cfgPrincipal').value = config.principal || '';
  $('cfgPrincipal').disabled = !projeto;
  $('cfgMotor').replaceChildren(...['pdflatex', 'xelatex', 'lualatex'].map((m) => el('option', { value: m, disabled: !motores.includes(m) }, nomeMotor(m) + (motores.includes(m) ? '' : ' (não instalado)'))));
  $('cfgMotor').value = config.motor;
  $('cfgBib').value = config.bibliografia;
  $('cfgParar').checked = config.paraNoErro;
  $('cfgAuto').value = pref.auto;
  $('cfgFonte').value = pref.fonte;
  $('cfgQuebra').checked = pref.quebra;
  $('cfgSugestoes').checked = pref.sugestoes;
  $('cfgFechar').checked = pref.fechar;
  $('cfgDiagnostico').checked = pref.diagnostico;
  $('cfgPrevia').checked = pref.previa;
  $('cfgOrtografia').checked = pref.ortografia;
  $('cfgTema').value = pref.tema;
  $('cfgPdfEscuro').checked = pref.pdfEscuro;
  $('dlgConfig').showModal();
}
$('fecharConfig').onclick = () => $('dlgConfig').close();
$('cfgPrincipal').onchange = (e) => mudarConfig({ principal: e.target.value }).catch(falhou);
$('cfgMotor').onchange = (e) => mudarConfig({ motor: e.target.value }).catch(falhou);
$('cfgBib').onchange = (e) => mudarConfig({ bibliografia: e.target.value }).catch(falhou);
$('cfgParar').onchange = (e) => mudarConfig({ paraNoErro: e.target.checked }).catch(falhou);
$('cfgAuto').onchange = (e) => definir('auto', e.target.value);
$('cfgFonte').onchange = (e) => definir('fonte', Math.max(10, Math.min(28, +e.target.value || 14)));
$('cfgOrtografia').onchange = async (e) => {
  definir('ortografia', e.target.checked);
  await salvar(false);
  location.reload();  // o modo de entrada do editor só muda ao recarregar
};
for (const [id, k] of [['cfgQuebra', 'quebra'], ['cfgSugestoes', 'sugestoes'], ['cfgFechar', 'fechar'], ['cfgDiagnostico', 'diagnostico'],
  ['cfgPrevia', 'previa'], ['cfgPdfEscuro', 'pdfEscuro']]) {
  $(id).onchange = (e) => definir(k, e.target.checked);
}
$('cfgTema').onchange = (e) => definir('tema', e.target.value);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (pref.tema === 'sistema') aplicarPreferencias(); });

/* ================================================================ barra de inserção */

const BARRA = [
  ['B', 'Negrito (Ctrl+B)', 'fNegrito', 'font-weight:700'], ['I', 'Itálico (Ctrl+I)', 'fItalico', 'font-style:italic;font-family:Georgia,serif'], '|',
  ['Seção', 'Nova seção', 'iSecao'], ['$x$', 'Fórmula no texto (Ctrl+M)', 'iFormula'], ['Equação', 'Equação numerada (Ctrl+Shift+M)', 'iEquacao'], '|',
  ['a⁄b', 'Fração', () => inserir(TRECHOS.fracao), 'mat'], ['√x', 'Raiz', () => inserir(TRECHOS.raiz), 'mat'],
  ['∑', 'Somatório', () => inserir(TRECHOS.soma), 'mat'], ['∫', 'Integral', () => inserir(TRECHOS.integral), 'mat'],
  ['lim', 'Limite', () => inserir(TRECHOS.limite), 'mat'], ['Ω', 'Todos os símbolos', 'iSimbolo', 'mat'], '|',
  ['Lista', 'Lista com marcadores', 'iLista'], ['Figura', 'Figura (imagem)', 'iFigura'], ['Tabela', 'Tabela…', 'iTabela'],
  ['TikZ', 'Desenho TikZ', 'iTikz'], '|', ['\\ref', 'Referência cruzada', 'iReferencia'], ['\\cite', 'Citação', 'iCitacao'],
  ['Mais…', 'Mais itens para inserir', (ev) => abrirMenu(MENUS[2][1], ev.currentTarget)]
];
for (const item of BARRA) {
  if (item === '|') { $('barra').append(el('span', { class: 'sep' })); continue; }
  const [rotulo, titulo, acao, estilo] = item;
  const b = el('button', { title: titulo, 'aria-label': titulo, class: estilo === 'mat' ? 'mat' : '', style: estilo && estilo !== 'mat' ? estilo : null }, rotulo);
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = (ev) => (typeof acao === 'function' ? acao(ev) : executar(acao));
  $('barra').append(b);
}

/* ================================================================ divisores */

function arrastarDivisor(divisor, aoMover) {
  divisor.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    divisor.setPointerCapture(e.pointerId);
    divisor.classList.add('arrastando');
    document.body.style.userSelect = 'none';
    divisor.onpointermove = (ev) => aoMover(ev.clientX);
    divisor.onpointerup = () => {
      divisor.onpointermove = null;
      divisor.classList.remove('arrastando');
      document.body.style.userSelect = '';
      cm.refresh();
      visualizador.aplicarEscala(false);
    };
  });
}
arrastarDivisor($('divisorLateral'), (x) => {
  const w = Math.max(160, Math.min(520, x - $('lateral').getBoundingClientRect().left));
  $('lateral').style.width = w + 'px';
  memoria.gravar('larguraLateral', w);
  pref.larguraLateral = w;
});
arrastarDivisor($('divisorPdf'), (x) => {
  const w = Math.max(220, Math.min(innerWidth - 420, innerWidth - x));
  $('saida').style.width = w + 'px';
  memoria.gravar('larguraSaida', w);
  pref.larguraSaida = w;
});

/* ================================================================ início */

async function verificarCompilador() {
  const r = await api('status');
  motores = r.motores;
  ferramentas = r.ferramentas;
  $('alerta').hidden = motores.length > 0;
  if (!motores.length) {
    $('alerta').replaceChildren('Compilador LaTeX não encontrado. Você já pode escrever, mas para gerar o PDF instale o ',
      el('a', { href: 'https://miktex.org/download', target: '_blank', rel: 'noopener' }, 'MiKTeX'),
      ' (passo a passo no LEIA-ME) e volte a esta aba.');
  }
}
addEventListener('focus', () => { if (!$('alerta').hidden) verificarCompilador().catch(() => {}); });

(async function iniciar() {
  aplicarPreferencias();
  $('verCaixas').checked = pref.verCaixas;
  desenharSimbolos();
  mostrarPainel(pref.painel, true);
  if (!pref.lateralVisivel) definir('lateralVisivel', false);
  mostrarArea('vazio');
  try {
    await verificarCompilador();
    const { projetos } = await listarInicio();
    const ultimo = memoria.ler('projeto', null);
    if (projetos.includes(ultimo)) await abrirProjeto(ultimo);
    else if (projetos.length) await abrirProjeto(projetos[0]);
    else { estado('Crie seu primeiro projeto para começar.'); novoProjeto().catch(falhou); }
  } catch (e) { falhou(e); }
})();
