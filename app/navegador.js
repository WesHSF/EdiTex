'use strict';
/* Editor LaTeX — versão para navegador.
   Faz no próprio navegador o que o servidor.py faz no computador: guarda os projetos no
   IndexedDB, compila com o BusyTeX (TeX Live em WebAssembly) e responde às mesmas ações,
   para que a interface (editor.js e extras.js) funcione sem mudanças. */

(function () {
  const BASE = new URL('.', document.baseURI).href;
  const BUSYTEX = BASE + 'core/busytex';
  const PACOTES = BASE + 'tl';
  const PACOTES_TEXLYRE = 'https://texlive2026.texlyre.org';
  const MOTORES = ['pdflatex', 'xelatex', 'lualatex'];
  const TEXTO = new Set(['tex', 'bib', 'sty', 'cls', 'txt', 'md', 'csv', 'dat', 'bst', 'tikz', 'py', 'bbx', 'cbx', 'cfg', 'def', 'ltx', 'dtx', 'ins', 'gnuplot', 'table']);
  const IMAGENS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'eps', 'pdf']);
  const CONFIG_PADRAO = { principal: null, motor: 'pdflatex', bibliografia: 'auto', paraNoErro: false };
  const LIMITE_HISTORICO = 150;
  const JANELA_HISTORICO = 300e3;
  const PREVIA = '_previa_tikz';

  class Erro extends Error {}
  const ext = (c) => (c.match(/\.([^./]+)$/) || [, ''])[1].toLowerCase();
  const pastaDe = (c) => (c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '');
  const nomeBase = (c) => c.split('/').pop();
  const ehTexto = (c) => TEXTO.has(ext(c));
  const oculto = (c) => c.split('/').some((p) => p.startsWith('.')) || nomeBase(c).startsWith(PREVIA);

  /* ================================================================ armazenamento (IndexedDB) */

  let conexao = null;
  function bd() {
    if (!conexao) {
      conexao = new Promise((ok, erro) => {
        const r = indexedDB.open('editor-latex', 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore('projetos', { keyPath: 'nome' });
          d.createObjectStore('arquivos', { keyPath: 'chave' }).createIndex('projeto', 'projeto');
          d.createObjectStore('historico', { keyPath: 'chave' }).createIndex('arquivo', 'arquivo');
        };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => erro(new Erro('O navegador não deixou guardar dados. Ele pode estar em modo anônimo ou com o armazenamento desativado.'));
      });
    }
    return conexao;
  }
  const pedido = (r) => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
  async function loja(nome, modo = 'readonly') {
    return (await bd()).transaction(nome, modo).objectStore(nome);
  }
  async function gravarItem(nomeLoja, valor) {
    const t = (await bd()).transaction(nomeLoja, 'readwrite');
    t.objectStore(nomeLoja).put(valor);
    await new Promise((ok, erro) => { t.oncomplete = ok; t.onerror = () => erro(traduzirErroBd(t.error)); t.onabort = () => erro(traduzirErroBd(t.error)); });
  }
  async function apagarItens(nomeLoja, chaves) {
    if (!chaves.length) return;
    const t = (await bd()).transaction(nomeLoja, 'readwrite');
    for (const c of chaves) t.objectStore(nomeLoja).delete(c);
    await new Promise((ok, erro) => { t.oncomplete = ok; t.onerror = () => erro(t.error); });
  }
  function traduzirErroBd(e) {
    if (e && e.name === 'QuotaExceededError') return new Erro('O espaço do navegador para este site acabou. Baixe e exclua projetos antigos.');
    return e || new Erro('Não foi possível salvar no navegador.');
  }
  const chave = (projeto, caminho) => projeto + '\u0000' + caminho;

  // Os projetos ficam também na memória, para busca, índice e compilação rápidos.
  const projetos = new Map();   // nome -> { config, pastas:Set, arquivos: Map(caminho -> {dados, mtime}) }
  const saidas = new Map();     // nome -> Map(caminho -> Uint8Array) — synctex e prévias, só na memória

  async function listarProjetos() {
    const lista = await pedido((await loja('projetos')).getAll());
    return lista.map((p) => p.nome).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }
  async function carregar(nome) {
    nome = nomeValido(nome);
    if (projetos.has(nome)) return projetos.get(nome);
    const meta = await pedido((await loja('projetos')).get(nome));
    if (!meta) throw new Erro('Projeto não encontrado.');
    const itens = await pedido((await loja('arquivos')).index('projeto').getAll(nome));
    const P = { nome, config: { ...CONFIG_PADRAO, ...(meta.config || {}) }, pastas: new Set(meta.pastas || []), arquivos: new Map() };
    for (const it of itens) P.arquivos.set(it.caminho, { dados: it.dados, mtime: it.mtime });
    projetos.set(nome, P);
    return P;
  }
  async function salvarMeta(P) {
    await gravarItem('projetos', { nome: P.nome, config: P.config, pastas: [...P.pastas] });
  }
  async function escrever(P, caminho, dados) {
    const reg = { dados, mtime: Date.now() };
    await gravarItem('arquivos', { chave: chave(P.nome, caminho), projeto: P.nome, caminho, dados, mtime: reg.mtime });
    P.arquivos.set(caminho, reg);
    soltarUrl(P.nome, caminho);
  }
  async function remover(P, caminhos) {
    await apagarItens('arquivos', caminhos.map((c) => chave(P.nome, c)));
    for (const c of caminhos) { P.arquivos.delete(c); soltarUrl(P.nome, c); }
  }

  /* ================================================================ validação de nomes */

  function nomeValido(nome) {
    nome = (nome || '').trim();
    if (!/^[\p{L}\p{N}_ \-]{1,60}$/u.test(nome)) throw new Erro('Use apenas letras, números, espaços, hífen e sublinhado no nome.');
    return nome;
  }
  function caminhoValido(c) {
    c = (c || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const partes = c.split('/');
    if (!c || partes.some((p) => !p || p === '.' || p === '..' || p.startsWith('.') || /[<>:"|?*\u0000-\u001f]/.test(p) || p.length > 120)) {
      throw new Erro('Nome de arquivo inválido.');
    }
    return c;
  }
  function principalDe(P) {
    if (P.arquivos.has('main.tex')) return 'main.tex';
    for (const [c, a] of [...P.arquivos].sort()) {
      if (c.endsWith('.tex') && !oculto(c) && typeof a.dados === 'string' && a.dados.includes('\\documentclass')) return c;
    }
    return null;
  }
  function config(P) {
    const c = { ...P.config };
    if (!c.principal || !P.arquivos.has(c.principal)) c.principal = principalDe(P);
    return c;
  }

  /* ================================================================ URLs dos arquivos binários */

  const urls = new Map();
  function soltarUrl(projeto, caminho) {
    const k = chave(projeto, caminho);
    const u = urls.get(k);
    if (u) { URL.revokeObjectURL(u.url); urls.delete(k); }
  }
  const TIPOS = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', docx: 'application/octet-stream' };
  function url(projeto, caminho) {
    const P = projetos.get(projeto);
    const temp = saidas.get(projeto);
    let dados = null, mtime = 0;
    if (temp && temp.has(caminho)) { dados = temp.get(caminho); mtime = dados.__versao || 0; }
    else if (P && P.arquivos.has(caminho)) { const a = P.arquivos.get(caminho); dados = a.dados; mtime = a.mtime; }
    if (dados == null) return '';
    const k = chave(projeto, caminho);
    const u = urls.get(k);
    if (u && u.mtime === mtime) return u.url;
    if (u) URL.revokeObjectURL(u.url);
    const tipo = ext(caminho) === 'svg' ? 'text/plain' : (TIPOS[ext(caminho)] || 'application/octet-stream');   // SVG não executa scripts
    const nova = URL.createObjectURL(new Blob([dados], { type: tipo }));
    urls.set(k, { url: nova, mtime });
    return nova;
  }

  /* ================================================================ modelos */

  let listaModelos = null;
  async function modelos() {
    if (!listaModelos) {
      const r = await fetch(BASE + 'modelos/lista.json', { cache: 'no-cache' });
      if (!r.ok) throw new Erro('Não foi possível carregar a lista de modelos.');
      listaModelos = await r.json();
    }
    return listaModelos;
  }
  async function criarProjeto(nome, modelo, arquivos) {
    nome = nomeValido(nome);
    if ((await listarProjetos()).some((p) => p.toLowerCase() === nome.toLowerCase())) throw new Erro('Já existe um projeto com esse nome.');
    const P = { nome, config: { ...CONFIG_PADRAO }, pastas: new Set(), arquivos: new Map() };
    if (!arquivos) {
      const m = (await modelos()).find((x) => x.nome === modelo);
      if (!m) throw new Erro('Modelo não encontrado.');
      arquivos = [];
      for (const c of m.arquivos) {
        const r = await fetch(BASE + 'modelos/' + encodeURIComponent(m.nome) + '/' + c.split('/').map(encodeURIComponent).join('/'));
        if (!r.ok) throw new Erro('Não foi possível baixar o modelo.');
        arquivos.push([c, ehTexto(c) ? await r.text() : new Uint8Array(await r.arrayBuffer())]);
      }
    }
    await salvarMeta(P);
    projetos.set(nome, P);
    for (const [c, dados] of arquivos) {
      await escrever(P, c, dados);
      if (pastaDe(c)) P.pastas.add(pastaDe(c));
    }
    await salvarMeta(P);
    return nome;
  }

  /* ================================================================ histórico */

  async function historicoSalvar(P, caminho, conteudo, forcar) {
    const arq = chave(P.nome, caminho);
    const versoes = await pedido((await loja('historico')).index('arquivo').getAll(arq));
    versoes.sort((a, b) => (a.id < b.id ? -1 : 1));
    const agora = new Date();
    const ultima = versoes[versoes.length - 1];
    if (ultima) {
      if (ultima.conteudo === conteudo) return;
      if (!forcar && agora - ultima.criado < JANELA_HISTORICO && !ultima.rotulo) {
        await gravarItem('historico', { ...ultima, conteudo });
        return;
      }
    }
    let id = carimbo(agora);
    let t = agora.getTime();
    while (versoes.some((v) => v.id === id)) { t += 1000; id = carimbo(new Date(t)); }
    await gravarItem('historico', { chave: arq + '\u0000' + id, arquivo: arq, id, conteudo, rotulo: '', criado: agora.getTime() });
    const sobra = versoes.filter((v) => !v.rotulo).slice(0, Math.max(0, versoes.length + 1 - LIMITE_HISTORICO));
    await apagarItens('historico', sobra.map((v) => v.chave));
  }
  function carimbo(d) {
    const z = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
  }
  async function versoes(P, caminho) {
    const lista = await pedido((await loja('historico')).index('arquivo').getAll(chave(P.nome, caminho)));
    return lista.sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  /* ================================================================ índice, busca e substituição */

  function lerBib(texto, arquivo) {
    const entradas = [];
    const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
    let m;
    while ((m = re.exec(texto))) {
      const tipo = m[1].toLowerCase();
      if (['string', 'comment', 'preamble'].includes(tipo)) continue;
      let i = re.lastIndex, nivel = 1;
      while (i < texto.length && nivel) { if (texto[i] === '{') nivel++; else if (texto[i] === '}') nivel--; i++; }
      const corpo = texto.slice(re.lastIndex, i - 1);
      const campo = (nome) => {
        const c = corpo.match(new RegExp('\\b' + nome + '\\s*=\\s*(\\{(?:[^{}]|\\{[^{}]*\\})*\\}|"[^"]*"|\\d+)', 'i'));
        return c ? c[1].replace(/\s+/g, ' ').replace(/[{}"]/g, '').trim() : '';
      };
      entradas.push({ chave: m[2], tipo, autor: campo('author') || campo('editor'), titulo: campo('title'),
        ano: campo('year') || campo('date').slice(0, 4), arquivo, linha: texto.slice(0, m.index).split('\n').length });
    }
    return entradas;
  }
  function indice(P) {
    const rotulos = [], referencias = [], comandos = [];
    for (const [c, a] of P.arquivos) {
      if (oculto(c) || typeof a.dados !== 'string') continue;
      if (c.endsWith('.bib')) { referencias.push(...lerBib(a.dados, c)); continue; }
      if (!/\.(tex|sty)$/.test(c)) continue;
      a.dados.split('\n').forEach((linha, n) => {
        const limpa = linha.replace(/(?<!\\)%.*/, '');
        for (const m of limpa.matchAll(/\\label\{([^}]+)\}/g)) rotulos.push({ chave: m[1], arquivo: c, linha: n + 1, contexto: limpa.trim().slice(0, 120) });
        for (const m of limpa.matchAll(/\\(?:re)?newcommand\*?\{?\\([A-Za-z@]+)\}?(?:\[(\d)\])?(?:\[[^\]]*\])?\{(.*)\}\s*$/g)) {
          comandos.push({ nome: m[1], args: +(m[2] || 0), def: m[3].slice(0, 200) });
        }
        for (const m of limpa.matchAll(/\\DeclareMathOperator\*?\{?\\([A-Za-z]+)\}?\{([^}]*)\}/g)) comandos.push({ nome: m[1], args: 0, def: '\\operatorname{' + m[2] + '}' });
      });
    }
    return { rotulos, referencias, comandos };
  }
  function padraoBusca(termo, maiusculas, regex) {
    try {
      return new RegExp(regex ? termo : termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), maiusculas ? 'g' : 'gi');
    } catch (e) {
      throw new Erro('Expressão regular inválida: ' + e.message);
    }
  }
  function buscar(P, termo, maiusculas, regex) {
    if (!termo) return [];
    const re = padraoBusca(termo, maiusculas, regex);
    const resultados = [];
    for (const [c, a] of [...P.arquivos].sort()) {
      if (oculto(c) || typeof a.dados !== 'string' || !ehTexto(c)) continue;
      const linhas = a.dados.split('\n');
      for (let n = 0; n < linhas.length; n++) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(linhas[n]))) {
          if (m[0] === '') { re.lastIndex++; continue; }
          resultados.push({ arquivo: c, linha: n + 1, inicio: m.index, fim: m.index + m[0].length, texto: linhas[n].slice(0, 300) });
          if (resultados.length >= 1000) return resultados;
        }
      }
    }
    return resultados;
  }
  async function substituir(P, termo, por, maiusculas, regex) {
    if (!termo) throw new Erro('Informe o texto a procurar.');
    const re = padraoBusca(termo, maiusculas, regex);
    // \1 (como no Python) vira $1 (como no JavaScript)
    const troca = regex ? por.replace(/\$/g, '$$$$').replace(/\\(\d)/g, '$$$1') : () => por;
    const arquivos = [];
    let total = 0;
    for (const [c, a] of [...P.arquivos]) {
      if (oculto(c) || typeof a.dados !== 'string' || !ehTexto(c)) continue;
      const n = (a.dados.match(re) || []).length;
      if (!n) continue;
      const depois = a.dados.replace(re, troca);
      if (depois === a.dados) continue;
      await historicoSalvar(P, c, a.dados, true);
      await escrever(P, c, depois);
      await historicoSalvar(P, c, depois, true);
      arquivos.push({ caminho: c, n });
      total += n;
    }
    return { arquivos, total };
  }

  /* ================================================================ zip (exportar e importar) */

  async function zipProjeto(P, comPasta) {
    const zip = new JSZip();
    const base = comPasta ? zip.folder(P.nome) : zip;
    for (const [c, a] of P.arquivos) if (!oculto(c)) base.file(c, a.dados);
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }
  async function importarZip(blob, nomeSugerido) {
    let zip;
    try { zip = await JSZip.loadAsync(blob); } catch (e) { throw new Erro('Este arquivo não é um .zip válido.'); }
    let entradas = Object.values(zip.files).filter((f) => !f.dir && !/(^|\/)(__MACOSX|\.)/.test(f.name));
    if (!entradas.length) throw new Erro('O .zip está vazio.');
    const raizes = new Set(entradas.map((f) => f.name.split('/')[0]));
    let prefixo = '';
    if (raizes.size === 1 && entradas.every((f) => f.name.includes('/'))) prefixo = [...raizes][0] + '/';
    const arquivos = [];
    for (const f of entradas) {
      const c = f.name.slice(prefixo.length);
      if (/\.(aux|log|toc|out|nav|snm|synctex\.gz|fls|fdb_latexmk|bbl|blg|bcf|run\.xml)$/i.test(c)) continue;
      try { caminhoValido(c); } catch (e) { continue; }
      if (!ehTexto(c) && !IMAGENS.has(ext(c))) continue;
      arquivos.push([c, ehTexto(c) ? await f.async('string') : await f.async('uint8array')]);
    }
    if (!arquivos.length) throw new Erro('O .zip não tem arquivos .tex, .bib ou imagens.');
    let nome = (prefixo.slice(0, -1) || nomeSugerido || 'Projeto importado').replace(/[^\p{L}\p{N}_ \-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'Projeto importado';
    const existentes = (await listarProjetos()).map((p) => p.toLowerCase());
    let final = nome, n = 2;
    while (existentes.includes(final.toLowerCase())) final = nome + ' ' + n++;
    return criarProjeto(final, null, arquivos);
  }

  /* ================================================================ DOI */

  async function baixarDoi(doi) {
    doi = (doi || '').trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '');
    if (!/^10\.\d{4,9}\/\S+$/.test(doi)) throw new Erro('Isso não parece um DOI. Exemplo: 10.1090/S0002-9939-1959-0102765-2');
    let r;
    try {
      r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(doi) + '/transform/application/x-bibtex');
      if (r.status === 404) r = await fetch('https://doi.org/' + doi, { headers: { Accept: 'application/x-bibtex' } });
    } catch (e) {
      throw new Erro('Sem conexão com a internet para buscar o DOI.');
    }
    if (!r.ok) throw new Erro('O DOI não foi encontrado (erro ' + r.status + ').');
    const texto = (await r.text()).trim();
    if (!texto.startsWith('@')) throw new Erro('O serviço de DOI não devolveu uma referência BibTeX.');
    return texto;
  }
  async function acrescentarBib(P, arquivoBib, bibtex) {
    const alvo = caminhoValido(arquivoBib || 'referencias.bib');
    if (!alvo.endsWith('.bib')) throw new Erro('Escolha um arquivo .bib.');
    const existente = P.arquivos.has(alvo) ? P.arquivos.get(alvo).dados : '';
    const m = bibtex.match(/@(\w+)\s*\{\s*([^,\s]+)\s*,/);
    if (!m) throw new Erro('Referência BibTeX inválida.');
    const autor = bibtex.match(/author\s*=\s*\{\s*([^,{}]+)/i);
    const ano = bibtex.match(/year\s*=\s*\{?\s*(\d{4})/i);
    const base = ((autor ? autor[1].trim().split(/\s+/).pop() : 'ref').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') || 'ref') + (ano ? ano[1] : '');
    const chaves = new Set([...existente.matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,/g)].map((x) => x[1]));
    let k = base, n = 0;
    while (chaves.has(k)) k = base + 'abcdefghijklmnopqrstuvwxyz'[n++];
    const doi = bibtex.match(/doi\s*=\s*\{([^}]+)\}/i);
    if (doi && existente.toLowerCase().includes(doi[1].toLowerCase())) throw new Erro('Esta referência já está em ' + alvo + '.');
    let entrada = bibtex.slice(0, m.index) + '@' + m[1] + '{' + k + ',' + bibtex.slice(m.index + m[0].length);
    entrada = entrada.replace(/,\s*(\w+)\s*=/g, ',\n  $1 =').replace(/\}\s*\}\s*$/, '}\n}');
    const novo = existente + (existente && !existente.endsWith('\n') ? '\n' : '') + '\n' + entrada + '\n';
    await escrever(P, alvo, novo);
    return { chave: k, arquivo: alvo };
  }

  /* ================================================================ compilador (BusyTeX) */

  let modulo = null;      // import('lib/busytex.mjs')
  let corredor = null;    // BusyTexRunner pronto
  let iniciando = null;
  let avisoProgresso = () => {};
  const estadoMotor = { pronto: false, progresso: 0, erro: null };

  async function obterCorredor() {
    if (corredor) return corredor;
    if (iniciando) return iniciando;
    iniciando = (async () => {
      if (!modulo) modulo = await import(BASE + 'lib/busytex.mjs');
      const r = new modulo.BusyTexRunner({
        busytexBasePath: BUSYTEX,
        preloadDataPackages: [BUSYTEX + '/texlive-basic.js'],
        onDownloadProgress: (p) => { estadoMotor.progresso = p.percent; avisoProgresso(p.percent); }
      });
      try {
        await r.initialize(true);
      } catch (e) {
        estadoMotor.erro = 'Não foi possível preparar o compilador: ' + (e.message || e) + '. Confira a internet e recarregue a página.';
        throw new Erro(estadoMotor.erro);
      }
      estadoMotor.pronto = true;
      estadoMotor.erro = null;
      corredor = r;
      return r;
    })();
    try { return await iniciando; } finally { iniciando = null; }
  }
  function enderecosPacotes() {
    let e = PACOTES;
    try { if (JSON.parse(localStorage.getItem('latex.pacotesTexlyre') ?? 'true')) e += '|' + PACOTES_TEXLYRE; } catch (x) { e += '|' + PACOTES_TEXLYRE; }
    return e;
  }

  let fila = Promise.resolve();
  const emFila = (fn) => { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; };
  let interrompido = false;

  function motorMagico(texto) {
    const m = texto.slice(0, 3000).match(/^%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*(\w+)/im);
    return m && MOTORES.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
  }
  function arquivosParaCompilar(P, excluir) {
    const lista = [];
    const saidaPdf = excluir ? excluir.replace(/\.tex$/, '.pdf') : null;
    for (const [c, a] of P.arquivos) {
      if (c === excluir || c === saidaPdf || oculto(c)) continue;
      lista.push({ path: c, content: typeof a.dados === 'string' ? a.dados : new Uint8Array(a.dados) });
    }
    return lista;
  }

  async function compilar(nome, principalPedido, motorPedido) {
    const P = await carregar(nome);
    const cfg = config(P);
    const principal = principalPedido || cfg.principal;
    if (!principal) throw new Erro('Este projeto não tem um arquivo .tex principal.');
    const reg = P.arquivos.get(principal);
    if (!reg || !principal.endsWith('.tex')) throw new Erro('Escolha um arquivo .tex como principal.');
    const fonte = reg.dados;
    const motor = motorMagico(fonte) || motorPedido || cfg.motor;
    if (!MOTORES.includes(motor)) throw new Erro('Compilador desconhecido.');
    const inicio = performance.now();
    interrompido = false;
    const r = await obterCorredor();
    const todos = [...P.arquivos.values()].map((a) => (typeof a.dados === 'string' ? a.dados : '')).join('\n');
    const usaBiblatex = /\\usepackage(\[[^\]]*\])?\{biblatex\}/.test(todos);
    const biberAuto = usaBiblatex && !/backend\s*=\s*bibtex/.test(todos);
    const bibtexAuto = !usaBiblatex && /\\bibliography\{/.test(todos);
    const bib = cfg.bibliografia;
    const Ferramenta = { pdflatex: modulo.PdfLatex, xelatex: modulo.XeLatex, lualatex: modulo.LuaLatex }[motor];
    let res;
    try {
      res = await new Ferramenta(r).compile({
        input: fonte, mainTexPath: principal, additionalFiles: arquivosParaCompilar(P, principal),
        bibtex: bib === 'bibtex' || (bib === 'auto' && bibtexAuto),
        biber: bib === 'biber' || (bib === 'auto' && biberAuto),
        makeindex: /\\makeindex\b|\\makeglossaries\b/.test(todos), rerun: true, remoteEndpoint: enderecosPacotes()
      });
    } catch (e) {
      corredor = null;   // o processo pode ter ficado inutilizável
      if (interrompido) throw new Erro('Compilação interrompida.');
      throw new Erro('O compilador falhou: ' + (e.message || e) + '. Tente de novo.');
    }
    if (interrompido) throw new Erro('Compilação interrompida.');
    const log = res.log || '';
    const pdfCaminho = principal.replace(/\.tex$/, '.pdf');
    const novo = !!(res.pdf && res.pdf.length);
    if (novo) {
      await escrever(P, pdfCaminho, res.pdf);
      if (res.synctex) {
        if (!saidas.has(P.nome)) saidas.set(P.nome, new Map());
        saidas.get(P.nome).set('.synctex:' + principal, res.synctex);
      }
    }
    const problemas = extrairProblemas(log, principal);
    for (const pr of problemas) {   // uma linha que o arquivo não tem veio de outro arquivo (pacote)
      const a = pr.arquivo && P.arquivos.get(pr.arquivo);
      if (pr.linha && (!a || typeof a.dados !== 'string' || pr.linha > a.dados.split('\n').length)) { pr.arquivo = null; pr.linha = null; }
    }
    const ok = !!res.success && novo;
    if (!ok && !problemas.some((p) => p.tipo === 'erro')) {
      const ultimas = log.split('\n').filter((l) => l.trim() && !/^(=+|\$ |EXITCODE|STDOUT|STDERR|LOG|TEXMFLOG|MISSFONTLOG)/.test(l)).slice(-3);
      problemas.unshift({ tipo: 'erro', arquivo: null, linha: null, texto: ultimas.join(' | ') || 'A compilação falhou.', detalhe: '' });
    }
    if (ok) {
      for (const [c, a] of P.arquivos) if (c.endsWith('.tex') && !oculto(c) && typeof a.dados === 'string') await historicoSalvar(P, c, a.dados, false);
    }
    const pags = log.match(/Output written on .*?\((\d+) pages?/);
    return {
      ok, pdf: P.arquivos.has(pdfCaminho) ? pdfCaminho : null, novo, motor,
      segundos: Math.round((performance.now() - inicio) / 100) / 10, paginas: pags ? +pags[1] : null,
      problemas, log: log.slice(-80000), saida: ''
    };
  }

  // A mesma leitura de log do servidor.py, adaptada aos caminhos do BusyTeX.
  function extrairProblemas(log, principal) {
    const problemas = [];
    const vistos = new Set();
    const dir = pastaDe(principal);
    const normalizar = (arq) => {
      if (!arq) return null;
      let a = arq.trim().replace(/^\/home\/web_user\/project_dir\//, '').replace(/^\.\//, '');
      if (a.startsWith('/')) return a;
      if (dir && !a.startsWith(dir + '/')) a = dir + '/' + a;
      return a;
    };
    const somar = (tipo, arquivo, linha, texto, detalhe = '') => {
      // ruídos próprios da compilação no navegador
      if (/Shell escape feature is not enabled|^==> Fatal error occurred|^Emergency stop/.test(texto)) return;
      const k = [tipo, arquivo, linha, texto].join('|');
      if (vistos.has(k) || problemas.length >= 200) return;
      vistos.add(k);
      problemas.push({ tipo, arquivo, linha, texto, detalhe: detalhe.trim() });
    };
    const ePrincipal = (a) => a && !a.startsWith('/') ;
    const pilha = [];
    const atualTex = () => { for (let i = pilha.length - 1; i >= 0; i--) if (pilha[i] && /\.tex$/.test(pilha[i])) return pilha[i]; return null; };
    const linhas = log.split('\n');
    const reArq = /\(((?:\.{0,2}\/|\/)?[^\s()"]*?\.(?:tex|sty|cls|cfg|def|clo|ldf|fd|bbl|aux|toc|out|lof|lot|nav|snm|bib|tikz|ltx|dtx|bbx|cbx|lbx))(?=[\s()]|$)?|\)/g;
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i];
      let m;
      if ((m = l.match(/^(?:error: )?(.+?\.(?:tex|sty|cls|bib|bbl|tikz|ltx)):(\d+): (.*)/))) {
        somar('erro', normalizar(m[1]), +m[2], m[3].trim(), linhas.slice(i + 1, i + 4).join('\n'));
      } else if (l.startsWith('! ')) {
        let num = null, culpado = null;
        for (const s of linhas.slice(i + 1, i + 12)) {
          const n = s.match(/^l\.(\d+)( .*?(\\[A-Za-z@]+)\s*$)?/);
          if (n) { num = +n[1]; culpado = n[3] || null; break; }
        }
        let texto = l.slice(2).trim();
        if (/Undefined control sequence/.test(texto) && culpado) texto += ' ' + culpado;
        const arq = atualTex();
        somar('erro', num && ePrincipal(normalizar(arq)) ? normalizar(arq) : (num ? principal : null), num, texto);
      } else {
        const w = l.match(/(LaTeX|Package [\w-]+|Class [\w-]+) Warning: (.*)/);
        if (w) {
          let texto = w[2];
          let j = i + 1;
          while (j < linhas.length && /^\(\S+\)\s{2,}/.test(linhas[j]) && j < i + 6) { texto += ' ' + linhas[j].replace(/^\(\S+\)\s+/, ''); j++; }
          const n = texto.match(/(?:on )?input line (\d+)/);
          const arq = normalizar(atualTex());
          somar('aviso', ePrincipal(arq) ? arq : null, n ? +n[1] : null, texto.replace(/\s+/g, ' ').trim());
        }
        const b = l.match(/^(Overfull|Underfull) \\([hv])box (\([^)]*\))?/);
        const n = l.match(/at lines? (\d+)/);
        if (b && n) {
          const arq = normalizar(atualTex());
          somar('caixa', ePrincipal(arq) ? arq : principal, +n[1], (b[1] === 'Overfull' ? 'Conteúdo ultrapassa a margem ' : 'Espaçamento esticado demais ') + (b[3] || ''));
        }
      }
      reArq.lastIndex = 0;
      while ((m = reArq.exec(l))) {
        if (m[0].startsWith('(')) pilha.push(m[1] || null);
        else if (pilha.length) pilha.pop();
        if (m[0] === '') reArq.lastIndex++;
      }
    }
    for (const l of linhas) {
      const m = l.match(/^(?:I couldn't open|I found no|Warning--|ERROR - |WARN - )(.*)/);
      if (m) somar(/^Warn|^WARN/.test(l) ? 'aviso' : 'erro', null, null, 'Bibliografia: ' + l.trim());
      const f = l.match(/^! LaTeX Error: File [`'](.+?)' not found/);
      if (f) for (const p of problemas) if (p.texto.includes(f[1]) && !p.texto.includes('versão online')) {
        p.texto += ' Na versão online, o pacote pode não estar disponível; se o nome estiver certo, use o editor no computador.';
      }
    }
    return problemas;
  }

  /* ================================================================ prévia TikZ */

  const FORA_DA_PREVIA = new Set(['hyperref', 'geometry', 'abntex2cite', 'fancyhdr', 'titlesec', 'biblatex', 'natbib', 'setspace', 'indentfirst', 'showframe', 'lipsum', 'cleveref', 'bookmark', 'nomencl', 'glossaries', 'imakeidx', 'makeidx', 'tocloft']);
  const COMANDOS_PREVIA = ['\\usepackage', '\\RequirePackage', '\\usetikzlibrary', '\\usepgfplotslibrary', '\\pgfplotsset', '\\tikzset', '\\definecolor', '\\colorlet', '\\newcommand', '\\renewcommand', '\\providecommand', '\\DeclareMathOperator', '\\setmainfont', '\\setsansfont', '\\setmonofont', '\\setmathfont', '\\tikzstyle', '\\pgfdeclare', '\\newtheorem'];
  function instrucoesDoPreambulo(texto, motor) {
    const i = texto.indexOf('\\begin{document}');
    const pre = (i >= 0 ? texto.slice(0, i) : texto).replace(/(?<!\\)%.*/g, '');
    const instrucoes = [];
    let k = 0;
    while (k < pre.length) {
      if (pre[k] !== '\\') { k++; continue; }
      const nome = pre.slice(k).match(/^\\[A-Za-z@]+/);
      if (!nome) { k++; continue; }
      let j = k + nome[0].length;
      for (;;) {
        let a = j;
        while (a < pre.length && /\s/.test(pre[a])) a++;
        if (pre[a] === '[' || pre[a] === '{') {
          const abre = pre[a], fecha = abre === '[' ? ']' : '}';
          let nivel = 0, b = a;
          for (; b < pre.length; b++) {
            if (pre[b] === '\\') { b++; continue; }
            if (pre[b] === abre) nivel++;
            else if (pre[b] === fecha && --nivel === 0) break;
          }
          j = b + 1;
        } else if (pre[a] === '\\' && ['\\newcommand', '\\renewcommand', '\\providecommand', '\\DeclareMathOperator'].includes(nome[0])) {
          const m2 = pre.slice(a).match(/^\\[A-Za-z@]+/);
          j = a + (m2 ? m2[0].length : 1);
        } else break;
      }
      instrucoes.push(pre.slice(k, j).trim());
      k = j;
    }
    return instrucoes.filter((ins) => {
      if (!COMANDOS_PREVIA.some((c) => ins.startsWith(c))) return false;
      if (/^\\(usepackage|RequirePackage)/.test(ins)) {
        const m = ins.match(/\{([^}]*)\}\s*$/);
        const nomes = new Set(m ? m[1].split(',').map((x) => x.trim()) : []);
        if ([...nomes].some((n) => FORA_DA_PREVIA.has(n))) return false;
        if (motor === 'pdflatex' && ['fontspec', 'unicode-math', 'polyglossia'].some((n) => nomes.has(n))) return false;
        if (motor !== 'pdflatex' && nomes.has('inputenc')) return false;
      }
      if (/^\\set(main|sans|mono|math)font/.test(ins) && motor === 'pdflatex') return false;
      return true;
    });
  }
  async function previaTikz(nome, codigo, arquivo) {
    const P = await carregar(nome);
    const cfg = config(P);
    let origem = arquivo && P.arquivos.has(arquivo) && String(P.arquivos.get(arquivo).dados).includes('\\documentclass') ? arquivo : cfg.principal;
    if (!origem) throw new Erro('Defina um arquivo principal para a prévia usar o preâmbulo dele.');
    const fonte = P.arquivos.get(origem).dados;
    const motor = motorMagico(fonte) || cfg.motor;
    const classe = fonte.match(/\\documentclass(\[[^\]]*\])?\{([^}]*)\}/);
    let instr = instrucoesDoPreambulo(fonte, motor);
    if (classe && classe[2] === 'beamer') instr = instr.filter((x) => !x.includes('beamer'));
    if (!instr.some((x) => x.includes('tikz') || x.includes('pgfplots'))) instr.unshift('\\usepackage{tikz}');
    const cabecalho = '\\documentclass[border=6pt]{standalone}\n' + instr.join('\n') + '\n\\begin{document}\n';
    const doc = cabecalho + codigo + '\n\\end{document}\n';
    const r = await obterCorredor();
    const Ferramenta = { pdflatex: modulo.PdfLatex, xelatex: modulo.XeLatex, lualatex: modulo.LuaLatex }[motor];
    const dir = pastaDe(origem);
    const res = await new Ferramenta(r).compile({ input: doc, mainTexPath: (dir ? dir + '/' : '') + PREVIA + '.tex',
      additionalFiles: arquivosParaCompilar(P, null), rerun: false, remoteEndpoint: enderecosPacotes() });
    const desloc = cabecalho.split('\n').length - 1;
    const problemas = extrairProblemas(res.log || '', PREVIA + '.tex').filter((p) => p.tipo === 'erro')
      .map((p) => ({ ...p, arquivo: null, linha: p.linha ? Math.max(1, p.linha - desloc) : null }));
    const caminho = (dir ? dir + '/' : '') + PREVIA + '.pdf';
    if (res.pdf && res.pdf.length) {
      if (!saidas.has(P.nome)) saidas.set(P.nome, new Map());
      const dados = res.pdf;
      dados.__versao = Date.now();
      saidas.get(P.nome).set(caminho, dados);
    }
    return { ok: !!res.success && !!(res.pdf && res.pdf.length), pdf: res.pdf && res.pdf.length ? caminho : null, problemas, motor };
  }

  /* ================================================================ SyncTeX */

  const cacheSync = new WeakMap();
  async function lerSynctex(bytes) {
    if (cacheSync.has(bytes)) return cacheSync.get(bytes);
    let texto;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      texto = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } else texto = new TextDecoder().decode(bytes);
    const entradas = new Map();
    const caixas = [];   // { pagina, tag, linha, h, v, W, H, D, tipo }
    let unidade = 1, dx = 0, dy = 0, pagina = 0, conteudo = false;
    const bp = (x) => (x * unidade) / 65781.76;
    for (const l of texto.split('\n')) {
      if (!conteudo) {
        let m;
        if ((m = l.match(/^Input:(\d+):(.*)$/))) entradas.set(+m[1], m[2]);
        else if ((m = l.match(/^Unit:(\d+)/))) unidade = +m[1];
        else if ((m = l.match(/^X Offset:(-?\d+)/))) dx = +m[1];
        else if ((m = l.match(/^Y Offset:(-?\d+)/))) dy = +m[1];
        else if (l.startsWith('Content:')) conteudo = true;
        continue;
      }
      const c = l[0];
      if (c === '{') { pagina = parseInt(l.slice(1), 10); continue; }
      if (c === 'I') { const m = l.match(/^Input:(\d+):(.*)$/); if (m) entradas.set(+m[1], m[2]); continue; }
      if (!'[(vhxkg$'.includes(c) || !c) continue;
      const m = l.slice(1).match(/^(\d+),(\d+):(-?\d+),(-?\d+)(?::(-?\d+),?(-?\d+)?,?(-?\d+)?)?/);
      if (!m) continue;
      const caixa = { pagina, tag: +m[1], linha: +m[2], h: bp(+m[3] + dx), v: bp(+m[4] + dy), tipo: c };
      if ('[(vh'.includes(c)) { caixa.W = bp(+(m[5] || 0)); caixa.H = bp(+(m[6] || 0)); caixa.D = bp(+(m[7] || 0)); }
      else if (c === 'k') { caixa.W = bp(+(m[5] || 0)); caixa.H = 0; caixa.D = 0; }
      else { caixa.W = 0; caixa.H = 0; caixa.D = 0; }
      caixas.push(caixa);
    }
    const r = { entradas, caixas };
    cacheSync.set(bytes, r);
    return r;
  }
  function caminhoDaEntrada(caminho, principal) {
    let c = caminho.replace(/^\/home\/web_user\/project_dir\//, '').replace(/\/\.\//g, '/').replace(/^\.\//, '');
    if (c.startsWith('/')) return null;
    const dir = pastaDe(principal);
    if (dir && !c.startsWith(dir + '/')) c = dir + '/' + c;
    return c;
  }
  async function dadosSync(P) {
    const cfg = config(P);
    const bytes = saidas.get(P.nome) && saidas.get(P.nome).get('.synctex:' + cfg.principal);
    if (!bytes) throw new Erro('Compile o documento antes de sincronizar com o PDF.');
    return { sync: await lerSynctex(bytes), principal: cfg.principal };
  }
  async function syncParaPdf(nome, arquivo, linha) {
    const P = await carregar(nome);
    const { sync, principal } = await dadosSync(P);
    const tags = [...sync.entradas].filter(([, c]) => caminhoDaEntrada(c, principal) === arquivo).map(([t]) => t);
    if (!tags.length) throw new Erro('Este arquivo não aparece no PDF. Ele está incluído no documento principal?');
    const doArquivo = sync.caixas.filter((c) => tags.includes(c.tag));
    const linhasComCaixa = [...new Set(doArquivo.map((c) => c.linha))].sort((a, b) => a - b);
    if (!linhasComCaixa.length) throw new Erro('Não encontrei este trecho no PDF.');
    let alvo = linhasComCaixa.find((l) => l >= linha);
    if (alvo === undefined || alvo - linha > 20) alvo = linhasComCaixa.filter((l) => l <= linha).pop() ?? linhasComCaixa[0];
    let caixas = doArquivo.filter((c) => c.linha === alvo && (c.tipo === '(' || c.tipo === 'h') && c.W > 0);
    if (!caixas.length) {
      const pts = doArquivo.filter((c) => c.linha === alvo);
      caixas = pts.map((p) => ({ ...p, W: Math.max(p.W, 30), H: Math.max(p.H, 8) }));
    }
    return { caixas: caixas.slice(0, 30).map((c) => ({ pagina: c.pagina, h: c.h, v: c.v, W: c.W, H: c.H || 8 })) };
  }
  async function syncParaCodigo(nome, pagina, x, y) {
    const P = await carregar(nome);
    const { sync, principal } = await dadosSync(P);
    let melhor = null, melhorArea = Infinity, perto = null, menorDist = Infinity;
    for (const c of sync.caixas) {
      if (c.pagina !== pagina) continue;
      const arq = caminhoDaEntrada(sync.entradas.get(c.tag) || '', principal);
      if (!arq || !P.arquivos.has(arq)) continue;
      if ((c.tipo === '(' || c.tipo === 'h') && c.W > 0) {
        const dentro = x >= c.h && x <= c.h + c.W && y >= c.v - Math.max(c.H, 2) && y <= c.v + c.D + 1;
        const area = c.W * Math.max(c.H + c.D, 1);
        if (dentro && area < melhorArea) { melhor = { c, arq }; melhorArea = area; }
      }
      const d = Math.hypot(Math.max(c.h - x, 0, x - (c.h + (c.W || 0))), c.v - y);
      if (d < menorDist) { perto = { c, arq }; menorDist = d; }
    }
    const achado = melhor || perto;
    if (!achado) throw new Erro('Não encontrei o código correspondente a este ponto do PDF.');
    return { arquivo: achado.arq, linha: Math.max(1, achado.c.linha) };
  }

  /* ================================================================ ações (as mesmas do servidor.py) */

  const NAO_DISPONIVEL = 'Este recurso só existe no editor para computador.';

  async function chamar(acao, p, post, bruto) {
    switch (acao) {
      case 'status': return { motores: MOTORES, ferramentas: { bibtex: true, biber: true, makeindex: true, synctex: true }, versao: 'web' };
      case 'inicio': return { projetos: await listarProjetos(), modelos: (await modelos()).map((m) => m.nome) };
      case 'projeto': return { nome: await criarProjeto(p.nome, p.modelo) };
      case 'importar-zip': return { nome: await importarZip(p.blob, p.nome) };
      case 'parar':
        interrompido = true;
        if (corredor) { corredor.terminate(); corredor = null; }
        return { ok: true };
      case 'docx': case 'pasta-projetos': case 'escolher-pasta': case 'encerrar':
      case 'reconhecedor-instalar': case 'reconhecedor-remover': case 'reconhecer':
        throw new Erro(NAO_DISPONIVEL);
      case 'reconhecedor': return { instalado: false, instalando: false, passo: 0, total: 4, indisponivel: true };
      case 'reconhecedor-carregar': return { instalado: false };
      case 'motor': return { ...estadoMotor };
      case 'preparar': obterCorredor().catch(() => {}); return { ...estadoMotor };
    }

    const P = await carregar(p.projeto);

    switch (acao) {
      case 'arvore': {
        const arquivos = [];
        const pastas = new Set();
        for (const [c, a] of P.arquivos) {
          if (oculto(c)) continue;
          arquivos.push({ caminho: c, texto: ehTexto(c), tamanho: typeof a.dados === 'string' ? a.dados.length : a.dados.byteLength });
          let d = pastaDe(c);
          while (d) { pastas.add(d); d = pastaDe(d); }
        }
        for (const d of P.pastas) if (!oculto(d)) pastas.add(d);
        arquivos.sort((a, b) => a.caminho.toLowerCase().localeCompare(b.caminho.toLowerCase()));
        return { arquivos, pastas: [...pastas].sort(), config: config(P) };
      }
      case 'config': {
        if (!post) return config(P);
        for (const k of Object.keys(CONFIG_PADRAO)) if (k in p) P.config[k] = p[k];
        if (!MOTORES.includes(P.config.motor)) throw new Erro('Compilador desconhecido.');
        if (!['auto', 'bibtex', 'biber', 'nenhuma'].includes(P.config.bibliografia)) throw new Erro('Opção de bibliografia desconhecida.');
        P.config.paraNoErro = !!P.config.paraNoErro;
        await salvarMeta(P);
        return config(P);
      }
      case 'arquivo': {
        const c = caminhoValido(p.caminho);
        if (!P.arquivos.has(c)) throw new Erro('Arquivo não encontrado.');
        const d = P.arquivos.get(c).dados;
        return { conteudo: typeof d === 'string' ? d : new TextDecoder().decode(d) };
      }
      case 'indice': return indice(P);
      case 'buscar': return { resultados: buscar(P, p.termo || '', p.maiusculas === '1' || p.maiusculas === true, p.regex === '1' || p.regex === true) };
      case 'substituir': return substituir(P, p.termo || '', p.por || '', !!p.maiusculas, !!p.regex);
      case 'historico': {
        const c = caminhoValido(p.caminho);
        const lista = await versoes(P, c);
        if (p.versao) {
          const v = lista.find((x) => x.id === p.versao);
          if (!v) throw new Erro('Versão não encontrada.');
          return { conteudo: v.conteudo };
        }
        return { versoes: lista.map((v) => ({ id: v.id, rotulo: v.rotulo || '', tamanho: v.conteudo.length })) };
      }
      case 'rotular': {
        const lista = await versoes(P, caminhoValido(p.caminho));
        const v = lista.find((x) => x.id === p.versao);
        if (!v) throw new Erro('Versão não encontrada.');
        await gravarItem('historico', { ...v, rotulo: (p.rotulo || '').trim().slice(0, 80) });
        return { ok: true };
      }
      case 'zip': return zipProjeto(P, p.raiz !== '0');
      case 'salvar': case 'novo': case 'enviar': {
        const c = caminhoValido(p.caminho);
        const e = ext(c);
        const permitido = acao === 'enviar' ? (TEXTO.has(e) || IMAGENS.has(e)) : TEXTO.has(e);
        if (!permitido) throw new Erro('Tipo de arquivo não permitido: ' + (e ? '.' + e : '(sem extensão)'));
        if (acao === 'novo' && P.arquivos.has(c)) throw new Erro('Já existe um arquivo com esse nome.');
        if (acao === 'enviar' && P.arquivos.has(c) && !p.substituir) throw new Erro('Já existe um arquivo chamado ' + nomeBase(c) + '.');
        if (acao === 'enviar') {
          const bin = Uint8Array.from(atob(p.base64 || ''), (x) => x.charCodeAt(0));
          await escrever(P, c, ehTexto(c) ? new TextDecoder().decode(bin) : bin);
        } else {
          await escrever(P, c, p.conteudo || '');
          await historicoSalvar(P, c, p.conteudo || '', !!p.versao);
        }
        if (pastaDe(c) && !P.pastas.has(pastaDe(c))) { P.pastas.add(pastaDe(c)); await salvarMeta(P); }
        return { ok: true };
      }
      case 'pasta': {
        const c = caminhoValido(p.caminho);
        if (P.pastas.has(c) || P.arquivos.has(c)) throw new Erro('Já existe algo com esse nome.');
        P.pastas.add(c);
        await salvarMeta(P);
        return { ok: true };
      }
      case 'mover': {
        const de = caminhoValido(p.de), para = caminhoValido(p.para);
        const ehPasta = !P.arquivos.has(de);
        const afetados = ehPasta ? [...P.arquivos.keys()].filter((c) => c.startsWith(de + '/')) : [de];
        if (!afetados.length && !P.pastas.has(de)) throw new Erro('Arquivo não encontrado.');
        if (P.arquivos.has(para) || P.pastas.has(para)) throw new Erro('Já existe algo com o nome ' + nomeBase(para) + '.');
        if (ehPasta && (para + '/').startsWith(de + '/')) throw new Erro('Não é possível mover uma pasta para dentro dela mesma.');
        if (!ehPasta && !(TEXTO.has(ext(para)) || IMAGENS.has(ext(para)))) throw new Erro('Tipo de arquivo não permitido.');
        for (const c of afetados) {
          const novo = ehPasta ? para + c.slice(de.length) : para;
          await escrever(P, novo, P.arquivos.get(c).dados);
          for (const v of await versoes(P, c)) {
            await gravarItem('historico', { ...v, chave: chave(P.nome, novo) + '\u0000' + v.id, arquivo: chave(P.nome, novo) });
            await apagarItens('historico', [v.chave]);
          }
        }
        await remover(P, afetados);
        for (const d of [...P.pastas]) if (d === de || d.startsWith(de + '/')) { P.pastas.delete(d); P.pastas.add(para + d.slice(de.length)); }
        if (pastaDe(para)) P.pastas.add(pastaDe(para));
        if (P.config.principal && afetados.includes(P.config.principal)) P.config.principal = ehPasta ? para + P.config.principal.slice(de.length) : para;
        await salvarMeta(P);
        return { ok: true };
      }
      case 'excluir': {
        const c = caminhoValido(p.caminho);
        const afetados = P.arquivos.has(c) ? [c] : [...P.arquivos.keys()].filter((x) => x.startsWith(c + '/'));
        if (!afetados.length && !P.pastas.has(c)) throw new Erro('Arquivo não encontrado.');
        await remover(P, afetados);
        for (const d of [...P.pastas]) if (d === c || d.startsWith(c + '/')) P.pastas.delete(d);
        await salvarMeta(P);
        return { ok: true };
      }
      case 'renomear-projeto': case 'duplicar-projeto': {
        const novo = nomeValido(p.novo);
        if ((await listarProjetos()).some((x) => x.toLowerCase() === novo.toLowerCase())) throw new Erro('Já existe um projeto com esse nome.');
        const copia = [...P.arquivos].filter(([c]) => !oculto(c)).map(([c, a]) => [c, a.dados]);
        await criarProjeto(novo, null, copia);
        const N = projetos.get(novo);
        N.config = { ...P.config };
        for (const d of P.pastas) N.pastas.add(d);
        await salvarMeta(N);
        if (acao === 'renomear-projeto') {
          for (const [c] of P.arquivos) for (const v of await versoes(P, c)) {
            await gravarItem('historico', { ...v, chave: chave(novo, c) + '\u0000' + v.id, arquivo: chave(novo, c) });
          }
          await excluirProjeto(P);
        }
        return { nome: novo };
      }
      case 'excluir-projeto': await excluirProjeto(P); return { ok: true };
      case 'limpar': return { removidos: 0 };
      case 'doi': return acrescentarBib(P, p.bib, await baixarDoi(p.doi));
      case 'compilar': return emFila(() => compilar(p.projeto, p.principal, p.motor));
      case 'tikz': return emFila(() => previaTikz(p.projeto, p.codigo || '', p.arquivo));
      case 'sync-pdf': return syncParaPdf(p.projeto, p.arquivo, +p.linha || 1);
      case 'sync-codigo': return syncParaCodigo(p.projeto, +p.pagina || 1, +p.x || 0, +p.y || 0);
    }
    throw new Erro('Ação desconhecida.');
  }

  async function excluirProjeto(P) {
    const hist = [];
    for (const [c] of P.arquivos) for (const v of await versoes(P, c)) hist.push(v.chave);
    await apagarItens('historico', hist);
    await remover(P, [...P.arquivos.keys()]);
    await apagarItens('projetos', [P.nome]);
    projetos.delete(P.nome);
    saidas.delete(P.nome);
  }

  window.Backend = {
    async api(acao, { params, corpo, bruto } = {}) {
      try {
        return await chamar(acao, { ...(params || {}), ...(corpo || {}) }, !!corpo, bruto);
      } catch (e) {
        if (e instanceof Erro) throw e;
        console.error(e);
        throw new Error('Erro no navegador: ' + (e && e.message ? e.message : e));
      }
    },
    url,
    aoProgresso(fn) { avisoProgresso = fn; },
    estadoMotor: () => ({ ...estadoMotor }),
    preparar: () => obterCorredor(),
    importarZip,
    async exportarTudo() {
      const zip = new JSZip();
      for (const nome of await listarProjetos()) {
        const P = await carregar(nome);
        const pasta = zip.folder(nome);
        for (const [c, a] of P.arquivos) if (!oculto(c)) pasta.file(c, a.dados);
      }
      return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    }
  };
})();
