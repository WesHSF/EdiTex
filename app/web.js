'use strict';
/* Ajustes da interface para a versão que roda no navegador (carregado depois de extras.js). */

(function () {
  // Recursos que dependem do computador: some da tela e dos menus.
  for (const id of ['pdfWord', 'quadroConverter']) { const e = $(id); if (e) e.remove(); }
  const fora = new Set(['exportarWord', 'pastaProjetos', 'encerrar', 'formulaDeImagem', 'reconhecedor', 'limpar', 'compilarDoZero']);
  for (const [, itens] of MENUS) {
    for (let i = itens.length - 1; i >= 0; i--) if (fora.has(itens[i])) itens.splice(i, 1);
    for (let i = itens.length - 1; i > 0; i--) if (itens[i] === '-' && itens[i - 1] === '-') itens.splice(i, 1);
    while (itens[itens.length - 1] === '-') itens.pop();
  }
  for (const id of fora) delete CMD[id];
  const iCompilar = MENU_COMPILAR.indexOf('compilarDoZero');
  if (iCompilar >= 0) MENU_COMPILAR.splice(iCompilar, 2);
  while (MENU_COMPILAR[MENU_COMPILAR.length - 1] === '-') MENU_COMPILAR.pop();

  // Configurações: a pasta dos projetos vira "Seus projetos neste navegador".
  const pasta = document.querySelector('#dlgConfig fieldset.inteira');
  if (pasta) {
    pasta.replaceChildren(
      el('legend', {}, 'Seus projetos'),
      el('p', { class: 'ajuda' }, 'Os projetos ficam guardados neste navegador, neste computador. Eles não vão para nenhum servidor. ' +
        'Limpar os dados de navegação apaga os projetos: baixe uma cópia de vez em quando.'),
      el('p', { class: 'ajuda', id: 'cfgEspaco' }),
      el('div', { class: 'linha-pasta' },
        el('button', { type: 'button', onclick: () => backupTudo().catch(falhou) }, 'Baixar todos os projetos (.zip)'),
        el('button', { type: 'button', onclick: () => importarZip() }, 'Importar projeto (.zip)')),
      el('label', { class: 'linha' }, el('input', { type: 'checkbox', id: 'cfgTexlyre' }),
        'Buscar no servidor do TeXlyre os pacotes que este site não tiver'));
    $('cfgTexlyre').checked = memoria.ler('pacotesTexlyre', true);
    $('cfgTexlyre').onchange = (e) => memoria.gravar('pacotesTexlyre', e.target.checked);
  }
  const abrirConfigWeb = abrirConfig;
  // eslint-disable-next-line no-global-assign
  abrirConfig = () => {
    abrirConfigWeb();
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((e) => {
        const mb = (x) => (x / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' MB';
        $('cfgEspaco').textContent = 'Espaço usado por este site no navegador (compilador e projetos): ' + mb(e.usage || 0) +
          (e.quota ? ' de ' + mb(e.quota) + ' disponíveis.' : '.');
      }).catch(() => {});
    }
  };

  // Importar e exportar
  const entrada = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true });
  document.body.append(entrada);
  function importarZip() { entrada.value = ''; entrada.click(); }
  entrada.onchange = async () => {
    const f = entrada.files[0];
    if (!f) return;
    try {
      estado('Importando ' + f.name + '…', 'trabalhando');
      const nome = await Backend.importarZip(f, f.name.replace(/\.zip$/i, ''));
      if ($('dlgConfig').open) $('dlgConfig').close();
      if ($('dlgProjetos').open) $('dlgProjetos').close();
      await abrirProjeto(nome);
      estado('Projeto "' + nome + '" importado.', 'ok');
    } catch (e) { falhou(e); }
  };
  async function backupTudo() {
    await salvar(false);
    estado('Preparando o .zip com todos os projetos…', 'trabalhando');
    baixar(await Backend.exportarTudo(), 'projetos-latex-' + new Date().toISOString().slice(0, 10) + '.zip');
    estado('Cópia de todos os projetos baixada.', 'ok');
  }
  comando('importarZip', 'Importar projeto (.zip)…', () => importarZip(), { cat: 'Arquivo' });
  comando('backupTudo', 'Baixar todos os projetos (.zip)', () => backupTudo(), { cat: 'Arquivo' });
  inserirNoMenu('Arquivo', 'abrirRapido', ['importarZip']);
  inserirNoMenu('Arquivo', 'baixarZip', ['backupTudo']);
  // Arrastar um .zip para a janela também importa.
  document.addEventListener('drop', (e) => {
    const f = e.dataTransfer && [...e.dataTransfer.files].find((x) => /\.zip$/i.test(x.name));
    if (!f || e.target.closest('#lateral') || e.defaultPrevented) return;
    e.preventDefault();
    entrada.files = e.dataTransfer.files;
    entrada.onchange();
  });

  // Projetos e pacotes
  const excluirProjetoWeb = excluirProjeto;
  // eslint-disable-next-line no-global-assign
  excluirProjeto = async (nome) => {
    if (!nome) return;
    if (!(await confirmar('Excluir projeto', 'O projeto "' + nome + '" será apagado deste navegador e não dá para desfazer. ' +
      'Se quiser guardar uma cópia, use antes Arquivo > Baixar projeto (.zip).', 'Excluir projeto'))) return;
    await Backend.api('excluir-projeto', { corpo: { projeto: nome } });
    if (nome === projeto) {
      projeto = '';
      const { projetos } = await listarInicio();
      if (projetos.length) await abrirProjeto(projetos[0]);
      else { limparTudo(); abrirDialogoProjetos(); }
    }
  };
  void excluirProjetoWeb;
  // eslint-disable-next-line no-global-assign
  excluirItem = async (caminho, ehPasta) => {
    if (!(await confirmar('Excluir ' + (ehPasta ? 'pasta' : 'arquivo'), '"' + caminho + '" será apagado e não dá para desfazer.', 'Excluir'))) return;
    await api('excluir', { corpo: { projeto, caminho } });
    for (const c of [...abas]) if (c === caminho || c.startsWith(caminho + '/')) fecharAba(c, true);
    for (const c of [...docs.keys()]) if (c === caminho || c.startsWith(caminho + '/')) docs.delete(c);
    await carregarArvore();
  };
  // eslint-disable-next-line no-global-assign
  sobre = () => formulario('Editor LaTeX (versão web)', [], 'Fechar', [
    'Editor LaTeX que roda inteiro no seu navegador. O compilador é o TeX Live 2026 em WebAssembly (BusyTeX), com pdfLaTeX, XeLaTeX, LuaLaTeX, BibTeX e Biber.',
    'Seus projetos ficam guardados só neste navegador. Para usar outro computador, baixe o .zip e importe lá.',
    'Código aberto sob a licença AGPL-3.0. Os créditos das bibliotecas estão no arquivo LICENSE do site.'
  ]);

  // Preparação do compilador: na primeira visita baixa cerca de 130 MB, depois fica guardado.
  let avisou = false;
  Backend.aoProgresso((p) => {
    if (!compilando) estado('Preparando o compilador: ' + p + '%. Só na primeira visita; depois ele fica guardado no navegador.', 'trabalhando');
    avisou = true;
  });
  setTimeout(() => {
    Backend.preparar().then(() => {
      if (avisou && !compilando) estado('Compilador pronto. Ctrl+Enter compila.', 'ok');
    }).catch((e) => { if (!compilando) falhou(e); });
  }, 800);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

})();

// A pasta dos projetos não existe no navegador
window.carregarPastaProjetos = async () => {};
