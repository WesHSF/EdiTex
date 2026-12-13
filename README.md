# Editor LaTeX (versão online)

Um editor LaTeX completo que roda inteiro no navegador. Não tem conta nem servidor: os projetos ficam guardados no próprio navegador de quem usa, e a compilação acontece na máquina da pessoa.

## O que tem

- Compila com **pdfLaTeX, XeLaTeX e LuaLaTeX**, com **BibTeX, Biber** (biblatex) e **makeindex**.
- **TikZ** e pgfplots, com prévia só da figura em que o cursor está.
- SyncTeX: clique no código para ver o trecho no PDF, ou dê dois cliques no PDF para voltar ao código.
- Lista de erros em português, com link para a linha.
- Modelos prontos: Trabalho ABNT (abnTeX2), lista de exercícios, prova, slides Beamer, notas de aula e figura TikZ.
- Atalhos de digitação de fórmulas (`ff` vira `\frac{}{}`, e assim por diante), prévia da fórmula sob o cursor, quadro de desenho e colar imagem ou tabela do Excel.
- Histórico de versões de cada arquivo, busca e substituição no projeto inteiro, referências por DOI.
- Baixar e importar projetos em `.zip`, e abrir o projeto no Overleaf.

## Limitações da versão online

- **Na primeira visita** o navegador baixa o compilador (cerca de 130 MB). Nas próximas vezes ele já está guardado.
- Os projetos ficam **neste navegador, neste computador**. Se os dados de navegação forem limpos, os projetos somem. Use *Arquivo > Baixar todos os projetos (.zip)* de vez em quando.
- O site traz os pacotes LaTeX mais usados. Se um documento pedir um pacote que não está aqui, o editor busca no servidor público do [TeXlyre](https://texlyre.org) (dá para desligar em Configurações). Se o servidor estiver fora do ar, esse pacote não compila.
- Ficam só no editor para computador: exportar para Word, reconhecer fórmula escrita à mão e escolher a pasta dos projetos.

## Como publicar no GitHub Pages

O maior arquivo tem 93 MB. O GitHub aceita até 100 MB por arquivo no `git`, mas o envio pela página do site aceita no máximo 25 MB por arquivo, então envie pelo `git` ou pelo **GitHub Desktop**.

1. Crie um repositório **público** no GitHub, por exemplo `editor-latex`.
2. Copie todo o conteúdo desta pasta para o repositório (incluindo o arquivo oculto `.nojekyll`).
3. Envie os arquivos:
   ```
   git init
   git add .
   git commit -m "Editor LaTeX online"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/editor-latex.git
   git push -u origin main
   ```
4. No repositório, abra **Settings > Pages**. Em *Build and deployment*, escolha *Deploy from a branch*, a branch `main` e a pasta `/ (root)`. Salve.
5. Em alguns minutos o editor estará em `https://SEU-USUARIO.github.io/editor-latex/`.

Para testar no seu computador antes de publicar, rode `python -m http.server` dentro desta pasta e abra `http://localhost:8000`. Abrir o `index.html` com dois cliques não funciona, porque o navegador bloqueia o compilador fora de um servidor.

## Licença

O compilador (BusyTeX, do projeto TeXlyre) é distribuído sob a **GNU AGPL 3.0**, e por isso este site também é: o código-fonte precisa continuar disponível para quem usa o site. Mantendo o repositório público, isso já está cumprido. Veja `LICENSE` e, para os demais componentes, `TERCEIROS.md`.
