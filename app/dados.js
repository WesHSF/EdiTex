'use strict';
/* Dados de referência: comandos para autocompletar, ambientes, pacotes e símbolos. */

// [comando (sem a barra), descrição]. "{}" marca onde o cursor fica.
window.DADOS_COMANDOS = [
  // estrutura
  ['documentclass{}', 'Classe do documento'], ['usepackage{}', 'Carregar pacote'],
  ['part{}', 'Parte'], ['chapter{}', 'Capítulo'], ['section{}', 'Seção'], ['subsection{}', 'Subseção'],
  ['subsubsection{}', 'Subsubseção'], ['paragraph{}', 'Parágrafo com título'], ['section*{}', 'Seção sem número'],
  ['tableofcontents', 'Sumário'], ['listoffigures', 'Lista de figuras'], ['listoftables', 'Lista de tabelas'],
  ['maketitle', 'Imprimir título'], ['title{}', 'Título'], ['author{}', 'Autor'], ['date{}', 'Data'],
  ['today', 'Data de hoje'], ['appendix', 'Início dos apêndices'], ['newpage', 'Nova página'],
  ['clearpage', 'Nova página e esvaziar figuras'], ['input{}', 'Incluir arquivo'], ['include{}', 'Incluir capítulo'],
  ['label{}', 'Rótulo para referência'], ['ref{}', 'Referência a um rótulo'], ['eqref{}', 'Referência a equação'],
  ['pageref{}', 'Página de um rótulo'], ['autoref{}', 'Referência com nome (hyperref)'], ['cref{}', 'Referência inteligente (cleveref)'],
  ['cite{}', 'Citação'], ['citeonline{}', 'Citação no texto (ABNT)'], ['citep{}', 'Citação entre parênteses (natbib)'],
  ['citet{}', 'Citação no texto (natbib)'], ['parencite{}', 'Citação entre parênteses (biblatex)'],
  ['textcite{}', 'Citação no texto (biblatex)'], ['nocite{}', 'Incluir na bibliografia sem citar'],
  ['bibliography{}', 'Arquivo .bib (BibTeX)'], ['bibliographystyle{}', 'Estilo da bibliografia'],
  ['addbibresource{}', 'Arquivo .bib (biblatex)'], ['printbibliography', 'Imprimir bibliografia (biblatex)'],
  ['footnote{}', 'Nota de rodapé'], ['url{}', 'Endereço web'], ['href{}{}', 'Link com texto'],
  ['caption{}', 'Legenda'], ['centering', 'Centralizar'], ['includegraphics[width=0.7\\linewidth]{}', 'Inserir imagem'],
  ['item ', 'Item de lista'], ['newcommand{}{}', 'Definir comando'], ['renewcommand{}{}', 'Redefinir comando'],
  ['newtheorem{}{}', 'Definir ambiente de teorema'], ['DeclareMathOperator{}{}', 'Definir operador'],
  ['newline', 'Quebra de linha'], ['linebreak', 'Quebra de linha sugerida'], ['noindent', 'Sem recuo'],
  ['vspace{}', 'Espaço vertical'], ['hspace{}', 'Espaço horizontal'], ['medskip', 'Espaço médio'],
  ['bigskip', 'Espaço grande'], ['smallskip', 'Espaço pequeno'], ['hfill', 'Preencher horizontal'], ['vfill', 'Preencher vertical'],
  ['linewidth', 'Largura da linha'], ['textwidth', 'Largura do texto'],
  // texto
  ['textbf{}', 'Negrito'], ['textit{}', 'Itálico'], ['emph{}', 'Ênfase'], ['underline{}', 'Sublinhado'],
  ['texttt{}', 'Monoespaçado'], ['textsc{}', 'Versalete'], ['textsf{}', 'Sem serifa'], ['textrm{}', 'Romano'],
  ['tiny', 'Tamanho minúsculo'], ['small', 'Tamanho pequeno'], ['normalsize', 'Tamanho normal'],
  ['large', 'Tamanho grande'], ['Large', 'Tamanho maior'], ['LARGE', 'Tamanho bem maior'], ['huge', 'Tamanho enorme'],
  ['textcolor{}{}', 'Texto colorido'], ['quad', 'Espaço'], ['qquad', 'Espaço duplo'], ['ldots', 'Reticências'],
  // matemática
  ['frac{}{}', 'Fração'], ['dfrac{}{}', 'Fração em destaque'], ['tfrac{}{}', 'Fração pequena'], ['sqrt{}', 'Raiz quadrada'],
  ['sqrt[n]{}', 'Raiz enésima'], ['binom{}{}', 'Binomial'], ['sum_{i=1}^{n}', 'Somatório'], ['prod_{i=1}^{n}', 'Produtório'],
  ['int_{a}^{b}', 'Integral'], ['iint', 'Integral dupla'], ['iiint', 'Integral tripla'], ['oint', 'Integral de linha'],
  ['lim_{x \\to }', 'Limite'], ['limsup', 'Limite superior'], ['liminf', 'Limite inferior'], ['sup', 'Supremo'], ['inf', 'Ínfimo'],
  ['max', 'Máximo'], ['min', 'Mínimo'], ['det', 'Determinante'], ['dim', 'Dimensão'], ['ker', 'Núcleo'], ['deg', 'Grau'],
  ['gcd', 'Máximo divisor comum'], ['sin', 'Seno'], ['cos', 'Cosseno'], ['tan', 'Tangente'], ['cot', 'Cotangente'],
  ['sec', 'Secante'], ['csc', 'Cossecante'], ['arcsin', 'Arco seno'], ['arccos', 'Arco cosseno'], ['arctan', 'Arco tangente'],
  ['sinh', 'Seno hiperbólico'], ['cosh', 'Cosseno hiperbólico'], ['ln', 'Logaritmo natural'], ['log', 'Logaritmo'],
  ['log_{}', 'Logaritmo na base'], ['exp', 'Exponencial'], ['operatorname{}', 'Operador com nome'],
  ['left(', 'Parêntese que cresce'], ['right)', 'Fecha parêntese que cresce'], ['left[', 'Colchete que cresce'],
  ['right]', 'Fecha colchete que cresce'], ['left\\{', 'Chave que cresce'], ['right\\}', 'Fecha chave que cresce'],
  ['left|', 'Barra que cresce'], ['right|', 'Fecha barra que cresce'], ['langle', 'Ângulo esquerdo'], ['rangle', 'Ângulo direito'],
  ['lfloor', 'Piso esquerdo'], ['rfloor', 'Piso direito'], ['lceil', 'Teto esquerdo'], ['rceil', 'Teto direito'],
  ['mathbb{}', 'Conjunto numérico (ℝ, ℕ…)'], ['mathbb{R}', 'Reais'], ['mathbb{N}', 'Naturais'], ['mathbb{Z}', 'Inteiros'],
  ['mathbb{Q}', 'Racionais'], ['mathbb{C}', 'Complexos'], ['mathcal{}', 'Letra caligráfica'], ['mathfrak{}', 'Letra gótica'],
  ['mathrm{}', 'Texto reto em fórmula'], ['mathbf{}', 'Negrito em fórmula'], ['boldsymbol{}', 'Símbolo em negrito'],
  ['text{}', 'Texto dentro de fórmula'], ['vec{}', 'Vetor'], ['hat{}', 'Chapéu'], ['bar{}', 'Barra'], ['overline{}', 'Barra longa'],
  ['underbrace{}_{}', 'Chave inferior'], ['overbrace{}^{}', 'Chave superior'], ['tilde{}', 'Til'], ['widetilde{}', 'Til largo'],
  ['dot{}', 'Derivada (ponto)'], ['ddot{}', 'Derivada segunda'], ['prime', 'Linha'], ['partial', 'Derivada parcial'],
  ['nabla', 'Nabla'], ['infty', 'Infinito'], ['cdot', 'Ponto central'], ['cdots', 'Reticências centrais'], ['vdots', 'Reticências verticais'],
  ['ddots', 'Reticências diagonais'], ['times', 'Vezes'], ['div', 'Divisão'], ['pm', 'Mais ou menos'], ['mp', 'Menos ou mais'],
  ['leq', 'Menor ou igual'], ['geq', 'Maior ou igual'], ['neq', 'Diferente'], ['approx', 'Aproximadamente'], ['equiv', 'Equivalente'],
  ['sim', 'Semelhante'], ['simeq', 'Assintótico'], ['cong', 'Congruente'], ['propto', 'Proporcional'], ['ll', 'Muito menor'], ['gg', 'Muito maior'],
  ['in', 'Pertence'], ['notin', 'Não pertence'], ['ni', 'Contém como elemento'], ['subset', 'Subconjunto'], ['subseteq', 'Subconjunto ou igual'],
  ['supset', 'Contém'], ['supseteq', 'Contém ou igual'], ['cup', 'União'], ['cap', 'Interseção'], ['bigcup_{}', 'União grande'],
  ['bigcap_{}', 'Interseção grande'], ['setminus', 'Diferença de conjuntos'], ['emptyset', 'Vazio'], ['varnothing', 'Vazio'],
  ['forall', 'Para todo'], ['exists', 'Existe'], ['nexists', 'Não existe'], ['neg', 'Negação'], ['land', 'E lógico'], ['lor', 'Ou lógico'],
  ['to', 'Seta (tende a)'], ['mapsto', 'Leva em'], ['rightarrow', 'Seta direita'], ['leftarrow', 'Seta esquerda'],
  ['Rightarrow', 'Implica'], ['Leftarrow', 'É implicado por'], ['Leftrightarrow', 'Se e somente se'], ['implies', 'Implica'],
  ['iff', 'Se e somente se'], ['circ', 'Composição'], ['angle', 'Ângulo'], ['perp', 'Perpendicular'], ['parallel', 'Paralelo'],
  ['triangle', 'Triângulo'], ['degree', 'Grau (gensymb)'], ['mid', 'Divide / tal que'], ['nmid', 'Não divide'],
  ['displaystyle', 'Estilo de destaque'], ['nonumber', 'Sem número nesta linha'], ['notag', 'Sem número nesta linha'],
  ['tag{}', 'Número personalizado'], ['qed', 'Fim de demonstração'], ['qedhere', 'Fim de demonstração aqui'],
  // gregas
  ['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ'], ['delta', 'δ'], ['epsilon', 'ϵ'], ['varepsilon', 'ε'], ['zeta', 'ζ'],
  ['eta', 'η'], ['theta', 'θ'], ['vartheta', 'ϑ'], ['iota', 'ι'], ['kappa', 'κ'], ['lambda', 'λ'], ['mu', 'μ'], ['nu', 'ν'],
  ['xi', 'ξ'], ['pi', 'π'], ['rho', 'ρ'], ['sigma', 'σ'], ['tau', 'τ'], ['upsilon', 'υ'], ['phi', 'ϕ'], ['varphi', 'φ'],
  ['chi', 'χ'], ['psi', 'ψ'], ['omega', 'ω'], ['Gamma', 'Γ'], ['Delta', 'Δ'], ['Theta', 'Θ'], ['Lambda', 'Λ'], ['Xi', 'Ξ'],
  ['Pi', 'Π'], ['Sigma', 'Σ'], ['Phi', 'Φ'], ['Psi', 'Ψ'], ['Omega', 'Ω'],
  // tikz e beamer
  ['draw', 'TikZ: desenhar'], ['fill', 'TikZ: preencher'], ['filldraw', 'TikZ: preencher e contornar'], ['node', 'TikZ: nó'],
  ['coordinate', 'TikZ: coordenada'], ['path', 'TikZ: caminho'], ['foreach', 'TikZ: repetição'], ['clip', 'TikZ: recortar'],
  ['usetikzlibrary{}', 'TikZ: biblioteca'], ['tikzset{}', 'TikZ: estilos'], ['addplot', 'pgfplots: curva'], ['addplot3', 'pgfplots: superfície'],
  ['pgfplotsset{compat=1.15}', 'pgfplots: compatibilidade'], ['frametitle{}', 'Beamer: título do slide'], ['pause', 'Beamer: pausa'],
  ['titlepage', 'Beamer: página de título'], ['usetheme{}', 'Beamer: tema'], ['usecolortheme{}', 'Beamer: cores'],
  ['only<>{}', 'Beamer: só neste passo'], ['uncover<>{}', 'Beamer: revelar'], ['alert{}', 'Beamer: destaque'],
  // abntex2
  ['imprimircapa', 'ABNT: capa'], ['imprimirfolhaderosto', 'ABNT: folha de rosto'], ['textual', 'ABNT: parte textual'],
  ['postextual', 'ABNT: parte pós-textual'], ['titulo{}', 'ABNT: título'], ['autor{}', 'ABNT: autor'], ['orientador{}', 'ABNT: orientador'],
  ['instituicao{}', 'ABNT: instituição'], ['local{}', 'ABNT: local'], ['data{}', 'ABNT: data'], ['preambulo{}', 'ABNT: natureza do trabalho']
];

window.DADOS_AMBIENTES = [
  ['document', 'Corpo do documento'], ['equation', 'Equação numerada'], ['equation*', 'Equação sem número'],
  ['align', 'Equações alinhadas'], ['align*', 'Equações alinhadas sem número'], ['gather', 'Equações centralizadas'],
  ['gather*', 'Centralizadas sem número'], ['multline', 'Equação em várias linhas'], ['split', 'Quebrar dentro de equation'],
  ['cases', 'Função por partes'], ['pmatrix', 'Matriz ( )'], ['bmatrix', 'Matriz [ ]'], ['vmatrix', 'Determinante | |'],
  ['matrix', 'Matriz sem delimitador'], ['array', 'Arranjo em fórmula'], ['itemize', 'Lista com marcadores'],
  ['enumerate', 'Lista numerada'], ['description', 'Lista de descrições'], ['figure', 'Figura flutuante'],
  ['table', 'Tabela flutuante'], ['tabular', 'Conteúdo da tabela'], ['center', 'Centralizado'], ['flushleft', 'Alinhado à esquerda'],
  ['flushright', 'Alinhado à direita'], ['minipage', 'Minipágina'], ['quote', 'Citação curta'], ['quotation', 'Citação longa'],
  ['verbatim', 'Texto literal'], ['abstract', 'Resumo'], ['resumo', 'Resumo (ABNT)'], ['theorem', 'Teorema'], ['lemma', 'Lema'],
  ['proposition', 'Proposição'], ['proposicao', 'Proposição'], ['corollary', 'Corolário'], ['definition', 'Definição'],
  ['definicao', 'Definição'], ['example', 'Exemplo'], ['exemplo', 'Exemplo'], ['remark', 'Observação'], ['proof', 'Demonstração'],
  ['tikzpicture', 'Desenho TikZ'], ['axis', 'Gráfico pgfplots'], ['scope', 'Escopo TikZ'], ['frame', 'Slide (Beamer)'],
  ['block', 'Bloco (Beamer)'], ['alertblock', 'Bloco de alerta (Beamer)'], ['exampleblock', 'Bloco de exemplo (Beamer)'],
  ['columns', 'Colunas (Beamer)'], ['column', 'Coluna (Beamer)'], ['solucao', 'Solução (modelo de lista)']
];

window.DADOS_PACOTES = [
  'amsmath', 'amssymb', 'amsthm', 'mathtools', 'graphicx', 'xcolor', 'hyperref', 'geometry', 'babel', 'fontenc', 'inputenc',
  'lmodern', 'fontspec', 'unicode-math', 'iftex', 'microtype', 'tikz', 'pgfplots', 'tikz-cd', 'booktabs', 'multirow',
  'array', 'tabularx', 'longtable', 'enumitem', 'caption', 'subcaption', 'float', 'wrapfig', 'siunitx', 'cleveref',
  'natbib', 'biblatex', 'abntex2cite', 'listings', 'minted', 'algorithm2e', 'algorithmicx', 'fancyhdr', 'titlesec',
  'setspace', 'indentfirst', 'comment', 'lipsum', 'csquotes', 'physics', 'gensymb', 'cancel', 'bm', 'mathrsfs',
  'esint', 'stmaryrd', 'tcolorbox', 'mdframed', 'multicol', 'pdfpages', 'standalone', 'url', 'xparse', 'etoolbox'
];

// Paleta de símbolos: [categoria, [[comando, glifo, nome], ...]]
window.DADOS_SIMBOLOS = [
  ['Gregas', [
    ['\\alpha', 'α', 'alfa'], ['\\beta', 'β', 'beta'], ['\\gamma', 'γ', 'gama'], ['\\delta', 'δ', 'delta'],
    ['\\epsilon', 'ϵ', 'épsilon'], ['\\varepsilon', 'ε', 'épsilon variante'], ['\\zeta', 'ζ', 'zeta'], ['\\eta', 'η', 'eta'],
    ['\\theta', 'θ', 'teta'], ['\\vartheta', 'ϑ', 'teta variante'], ['\\iota', 'ι', 'iota'], ['\\kappa', 'κ', 'capa'],
    ['\\lambda', 'λ', 'lambda'], ['\\mu', 'μ', 'mi'], ['\\nu', 'ν', 'ni'], ['\\xi', 'ξ', 'csi'], ['\\pi', 'π', 'pi'],
    ['\\rho', 'ρ', 'rô'], ['\\sigma', 'σ', 'sigma'], ['\\tau', 'τ', 'tau'], ['\\upsilon', 'υ', 'úpsilon'], ['\\phi', 'ϕ', 'fi'],
    ['\\varphi', 'φ', 'fi variante'], ['\\chi', 'χ', 'qui'], ['\\psi', 'ψ', 'psi'], ['\\omega', 'ω', 'ômega'],
    ['\\Gamma', 'Γ', 'gama maiúsculo'], ['\\Delta', 'Δ', 'delta maiúsculo'], ['\\Theta', 'Θ', 'teta maiúsculo'],
    ['\\Lambda', 'Λ', 'lambda maiúsculo'], ['\\Xi', 'Ξ', 'csi maiúsculo'], ['\\Pi', 'Π', 'pi maiúsculo'],
    ['\\Sigma', 'Σ', 'sigma maiúsculo'], ['\\Phi', 'Φ', 'fi maiúsculo'], ['\\Psi', 'Ψ', 'psi maiúsculo'], ['\\Omega', 'Ω', 'ômega maiúsculo']
  ]],
  ['Operadores', [
    ['\\pm', '±', 'mais ou menos'], ['\\mp', '∓', 'menos ou mais'], ['\\times', '×', 'vezes'], ['\\div', '÷', 'divisão'],
    ['\\cdot', '·', 'ponto'], ['\\circ', '∘', 'composição'], ['\\ast', '∗', 'asterisco'], ['\\star', '⋆', 'estrela'],
    ['\\oplus', '⊕', 'soma direta'], ['\\otimes', '⊗', 'produto tensorial'], ['\\sum', '∑', 'somatório'],
    ['\\prod', '∏', 'produtório'], ['\\coprod', '∐', 'coproduto'], ['\\int', '∫', 'integral'], ['\\iint', '∬', 'integral dupla'],
    ['\\iiint', '∭', 'integral tripla'], ['\\oint', '∮', 'integral de linha'], ['\\partial', '∂', 'derivada parcial'],
    ['\\nabla', '∇', 'nabla'], ['\\infty', '∞', 'infinito'], ['\\sqrt{}', '√', 'raiz'], ['\\frac{}{}', '⁄', 'fração'],
    ['\\lim', 'lim', 'limite'], ['\\wedge', '∧', 'cunha'], ['\\vee', '∨', 'ou'], ['\\setminus', '∖', 'diferença']
  ]],
  ['Relações', [
    ['=', '=', 'igual'], ['\\neq', '≠', 'diferente'], ['<', '<', 'menor'], ['>', '>', 'maior'], ['\\leq', '≤', 'menor ou igual'],
    ['\\geq', '≥', 'maior ou igual'], ['\\ll', '≪', 'muito menor'], ['\\gg', '≫', 'muito maior'], ['\\approx', '≈', 'aproximadamente'],
    ['\\equiv', '≡', 'equivalente'], ['\\cong', '≅', 'congruente'], ['\\sim', '∼', 'semelhante'], ['\\simeq', '≃', 'assintótico'],
    ['\\propto', '∝', 'proporcional'], ['\\perp', '⊥', 'perpendicular'], ['\\parallel', '∥', 'paralelo'], ['\\mid', '∣', 'divide'],
    ['\\nmid', '∤', 'não divide'], ['\\prec', '≺', 'precede'], ['\\succ', '≻', 'sucede'], ['\\models', '⊨', 'modela'], ['\\vdash', '⊢', 'deriva']
  ]],
  ['Conjuntos e lógica', [
    ['\\in', '∈', 'pertence'], ['\\notin', '∉', 'não pertence'], ['\\ni', '∋', 'contém elemento'], ['\\subset', '⊂', 'subconjunto'],
    ['\\subseteq', '⊆', 'subconjunto ou igual'], ['\\supset', '⊃', 'contém'], ['\\supseteq', '⊇', 'contém ou igual'],
    ['\\cup', '∪', 'união'], ['\\cap', '∩', 'interseção'], ['\\bigcup', '⋃', 'união grande'], ['\\bigcap', '⋂', 'interseção grande'],
    ['\\emptyset', '∅', 'vazio'], ['\\varnothing', '∅', 'vazio'], ['\\forall', '∀', 'para todo'], ['\\exists', '∃', 'existe'],
    ['\\nexists', '∄', 'não existe'], ['\\neg', '¬', 'negação'], ['\\land', '∧', 'e'], ['\\lor', '∨', 'ou'],
    ['\\mathbb{N}', 'ℕ', 'naturais'], ['\\mathbb{Z}', 'ℤ', 'inteiros'], ['\\mathbb{Q}', 'ℚ', 'racionais'],
    ['\\mathbb{R}', 'ℝ', 'reais'], ['\\mathbb{C}', 'ℂ', 'complexos'], ['\\aleph', 'ℵ', 'álef']
  ]],
  ['Setas', [
    ['\\to', '→', 'tende a'], ['\\gets', '←', 'recebe'], ['\\mapsto', '↦', 'leva em'], ['\\rightarrow', '→', 'seta direita'],
    ['\\leftarrow', '←', 'seta esquerda'], ['\\leftrightarrow', '↔', 'seta dupla'], ['\\Rightarrow', '⇒', 'implica'],
    ['\\Leftarrow', '⇐', 'é implicado'], ['\\Leftrightarrow', '⇔', 'equivale'], ['\\uparrow', '↑', 'cima'],
    ['\\downarrow', '↓', 'baixo'], ['\\nearrow', '↗', 'nordeste'], ['\\searrow', '↘', 'sudeste'],
    ['\\hookrightarrow', '↪', 'inclusão'], ['\\longrightarrow', '⟶', 'seta longa'], ['\\Longrightarrow', '⟹', 'implica longa'],
    ['\\rightleftharpoons', '⇌', 'equilíbrio']
  ]],
  ['Delimitadores', [
    ['\\left( \\right)', '( )', 'parênteses que crescem'], ['\\left[ \\right]', '[ ]', 'colchetes que crescem'],
    ['\\left\\{ \\right\\}', '{ }', 'chaves que crescem'], ['\\left| \\right|', '| |', 'módulo'], ['\\| \\|', '‖ ‖', 'norma'],
    ['\\langle \\rangle', '⟨ ⟩', 'produto interno'], ['\\lfloor \\rfloor', '⌊ ⌋', 'piso'], ['\\lceil \\rceil', '⌈ ⌉', 'teto']
  ]],
  ['Acentos e diversos', [
    ['\\hat{}', 'â', 'chapéu'], ['\\bar{}', 'ā', 'barra'], ['\\vec{}', 'a⃗', 'vetor'], ['\\dot{}', 'ȧ', 'ponto'],
    ['\\ddot{}', 'ä', 'dois pontos'], ['\\tilde{}', 'ã', 'til'], ['\\overline{}', 'x̅', 'barra longa'],
    ['\\ldots', '…', 'reticências'], ['\\cdots', '⋯', 'reticências centrais'], ['\\vdots', '⋮', 'reticências verticais'],
    ['\\ddots', '⋱', 'reticências diagonais'], ['\\angle', '∠', 'ângulo'], ['\\triangle', '△', 'triângulo'],
    ['\\square', '□', 'quadrado'], ['\\hbar', 'ℏ', 'h cortado'], ['\\ell', 'ℓ', 'ele cursivo'], ['\\Re', 'ℜ', 'parte real'],
    ['\\Im', 'ℑ', 'parte imaginária'], ['^{\\circ}', '°', 'grau'], ['\\dagger', '†', 'adaga'], ['\\checkmark', '✓', 'visto']
  ]]
];
