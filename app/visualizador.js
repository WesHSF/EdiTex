'use strict';
/* Visualizador de PDF baseado no PDF.js: zoom, posição preservada ao recompilar,
   destaque vindo do SyncTeX e duplo clique para ir ao código. */

pdfjsLib.GlobalWorkerOptions.workerSrc = 'app/vendor/pdfjs/pdf.worker.min.js';

class VisualizadorPDF {
  constructor(caixa, opcoes = {}) {
    this.caixa = caixa;
    this.opcoes = opcoes;
    this.doc = null;
    this.paginas = [];       // { div, canvas, largura, altura (pt), desenhada, tarefa }
    this.escala = 1;
    this.modo = opcoes.modo || 'largura';   // 'largura' | 'pagina' | número
    this.geracao = 0;
    this.observador = new IntersectionObserver((itens) => {
      for (const it of itens) if (it.isIntersecting) this.desenhar(Number(it.target.dataset.n));
    }, { root: caixa, rootMargin: '600px 0px' });
    caixa.classList.add('pdfv');
    caixa.addEventListener('scroll', () => this.avisarPagina(), { passive: true });
    caixa.addEventListener('wheel', (e) => {
      if (!e.ctrlKey || !this.doc) return;
      e.preventDefault();
      this.zoom(this.escala * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }, { passive: false });
    caixa.addEventListener('dblclick', (e) => {
      const div = e.target.closest('.pdfv-pagina');
      if (!div || !this.opcoes.aoClicar) return;
      const r = div.getBoundingClientRect();
      const n = Number(div.dataset.n);
      this.opcoes.aoClicar(n, (e.clientX - r.left) / this.escala, (e.clientY - r.top) / this.escala);
    });
    new ResizeObserver(() => {
      if (this.doc && typeof this.modo === 'string') this.aplicarEscala(false);
    }).observe(caixa);
  }

  async carregar(url) {
    const geracao = ++this.geracao;
    const tarefa = pdfjsLib.getDocument({
      url, standardFontDataUrl: 'app/vendor/pdfjs/standard_fonts/', isEvalSupported: false
    });
    const doc = await tarefa.promise;
    if (geracao !== this.geracao) { doc.destroy(); return; }
    const medidas = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const v = p.getViewport({ scale: 1 });
      medidas.push({ largura: v.width, altura: v.height });
    }
    if (geracao !== this.geracao) { doc.destroy(); return; }

    // guarda a posição relativa antes de trocar, para não "pular" ao recompilar
    const antes = this.posicao();
    const anterior = this.doc;
    this.doc = doc;
    this.escala = this.calcularEscala(medidas[0]);
    const novas = medidas.map((m, i) => this.criarPagina(i + 1, m));

    // desenha primeiro as páginas visíveis, fora da tela, e só então troca
    const visiveis = this.paginasNaFaixa(novas, antes);
    await Promise.all(visiveis.map((n) => this.desenhar(n, novas)));
    if (geracao !== this.geracao) return;
    this.observador.disconnect();
    const conteudo = document.createElement('div');
    conteudo.className = 'pdfv-conteudo';
    conteudo.append(...novas.map((p) => p.div));
    this.caixa.replaceChildren(conteudo);
    this.paginas = novas;
    this.restaurar(antes);
    for (const p of novas) this.observador.observe(p.div);
    if (anterior) anterior.destroy();
    this.avisarPagina();
  }

  limpar() {
    this.geracao++;
    if (this.doc) this.doc.destroy();
    this.doc = null;
    this.paginas = [];
    this.observador.disconnect();
    this.caixa.replaceChildren();
  }

  criarPagina(n, m) {
    const div = document.createElement('div');
    div.className = 'pdfv-pagina';
    div.dataset.n = n;
    div.style.width = Math.floor(m.largura * this.escala) + 'px';
    div.style.height = Math.floor(m.altura * this.escala) + 'px';
    return { n, div, canvas: null, largura: m.largura, altura: m.altura, desenhada: 0 };
  }

  calcularEscala(m) {
    if (typeof this.modo === 'number') return this.modo;
    if (!m) return 1;
    const largura = this.caixa.clientWidth - 24;
    const altura = this.caixa.clientHeight - 24;
    if (this.modo === 'pagina') return Math.max(0.2, Math.min(largura / m.largura, altura / m.altura));
    return Math.max(0.2, Math.min(4, largura / m.largura));
  }

  paginasNaFaixa(paginas, pos) {
    if (!paginas.length) return [];
    const centro = pos ? pos.pagina : 1;
    return [centro - 1, centro, centro + 1].filter((n) => n >= 1 && n <= paginas.length);
  }

  async desenhar(n, lista = this.paginas) {
    const p = lista[n - 1];
    if (!p || p.desenhada === this.escala || !this.doc) return;
    const escala = this.escala;
    p.desenhada = escala;
    const doc = this.doc;
    const pagina = await doc.getPage(n);
    const v = pagina.getViewport({ scale: escala * (window.devicePixelRatio || 1) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(v.width);
    canvas.height = Math.floor(v.height);
    canvas.style.width = Math.floor(p.largura * escala) + 'px';
    canvas.style.height = Math.floor(p.altura * escala) + 'px';
    try {
      await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
    } catch (e) {
      p.desenhada = 0;
      return;
    }
    if (doc !== this.doc || p.desenhada !== escala) return;
    if (p.canvas) p.canvas.remove();
    p.canvas = canvas;
    p.div.prepend(canvas);
  }

  aplicarEscala(manterCentro = true) {
    if (!this.doc) return;
    const antes = this.posicao();
    const nova = this.calcularEscala(this.paginas[0]);
    if (Math.abs(nova - this.escala) < 0.001 && typeof this.modo === 'string' && !manterCentro) return;
    this.escala = nova;
    for (const p of this.paginas) {
      p.div.style.width = Math.floor(p.largura * nova) + 'px';
      p.div.style.height = Math.floor(p.altura * nova) + 'px';
      if (p.canvas) {
        p.canvas.style.width = p.div.style.width;
        p.canvas.style.height = p.div.style.height;
      }
    }
    this.restaurar(antes);
    for (const n of this.paginasNaFaixa(this.paginas, this.posicao())) this.desenhar(n);
    if (this.opcoes.aoMudar) this.opcoes.aoMudar(this.estado());
  }

  zoom(valor) {
    if (valor === 'largura' || valor === 'pagina') this.modo = valor;
    else this.modo = Math.max(0.25, Math.min(5, valor));
    this.aplicarEscala(true);
  }

  posicao() {
    if (!this.paginas.length) return null;
    const topo = this.caixa.scrollTop;
    for (const p of this.paginas) {
      const ini = p.div.offsetTop;
      const fim = ini + p.div.offsetHeight;
      if (fim > topo) return { pagina: p.n, fracao: Math.max(0, (topo - ini) / p.div.offsetHeight), x: this.caixa.scrollLeft };
    }
    return { pagina: this.paginas.length, fracao: 0, x: 0 };
  }

  restaurar(pos) {
    if (!pos) return;
    const p = this.paginas[Math.min(pos.pagina, this.paginas.length) - 1];
    if (!p) return;
    this.caixa.scrollTop = p.div.offsetTop + pos.fracao * p.div.offsetHeight;
    this.caixa.scrollLeft = pos.x || 0;
  }

  irParaPagina(n) {
    const p = this.paginas[n - 1];
    if (p) this.caixa.scrollTop = p.div.offsetTop - 8;
  }

  centro() {
    // ponto do PDF no centro da área visível (para "ir ao código")
    const meio = this.caixa.scrollTop + this.caixa.clientHeight / 3;
    for (const p of this.paginas) {
      if (p.div.offsetTop + p.div.offsetHeight > meio) {
        return { pagina: p.n, x: p.largura / 2, y: Math.max(0, (meio - p.div.offsetTop) / this.escala) };
      }
    }
    return null;
  }

  destacar(caixas) {
    if (!caixas || !caixas.length) return;
    for (const d of this.caixa.querySelectorAll('.pdfv-destaque')) d.remove();
    let primeiro = null;
    for (const c of caixas) {
      const p = this.paginas[c.pagina - 1];
      if (!p) continue;
      const largura = c.W > 0 ? c.W : 40;
      const altura = c.H > 0 ? c.H : 10;
      const d = document.createElement('div');
      d.className = 'pdfv-destaque';
      d.style.left = ((c.h ?? c.x) * this.escala - 2) + 'px';
      d.style.top = ((c.v ?? c.y) - altura) * this.escala - 2 + 'px';
      d.style.width = largura * this.escala + 4 + 'px';
      d.style.height = altura * this.escala + 4 + 'px';
      p.div.appendChild(d);
      setTimeout(() => d.remove(), 2600);
      if (!primeiro) primeiro = { p, topo: ((c.v ?? c.y) - altura) * this.escala };
    }
    if (primeiro) {
      const alvo = primeiro.p.div.offsetTop + primeiro.topo - this.caixa.clientHeight / 3;
      this.caixa.scrollTo({ top: Math.max(0, alvo), behavior: 'smooth' });
    }
  }

  estado() {
    const pos = this.posicao();
    return { pagina: pos ? pos.pagina : 0, total: this.paginas.length, escala: this.escala, modo: this.modo };
  }

  avisarPagina() {
    if (this.opcoes.aoMudar) this.opcoes.aoMudar(this.estado());
  }
}

window.VisualizadorPDF = VisualizadorPDF;
