# Banca final · Fintech Factory Develop

Formulário on-line da banca final do Pitch Day (Edital, item 17). Cada avaliador pontua de 1 a 5 os cinco critérios oficiais. A nota de 0 a 10, o ranking e a situação de cada startup são calculados automaticamente. Tudo fica gravado numa planilha Google, que pode ser baixada em Excel.

- **Site:** página estática (`index.html` + `config.js`) publicada no GitHub Pages.
- **Dados:** planilha Google com um script (`apps-script/Code.gs`) que recebe as notas e mantém a aba **Ranking** sempre atualizada.
- **Excel:** a coordenação baixa um `.xlsx` com as abas Ranking, Avaliações e Regras direto no site. A planilha Google também pode ser baixada em *Arquivo > Fazer download > Microsoft Excel*. Cada avaliador pode baixar as próprias notas.

Enquanto `API_URL` estiver vazia em `config.js`, o site abre em **modo demonstração**, com dados de exemplo, e não grava nada.

## Critérios (item 17.2)

| # | Critério | O que a banca avalia |
|---|----------|----------------------|
| 1 | Evolução e resultados alcançados na validação | Se a startup apresentou avanços consistentes no desenvolvimento e na validação da solução, e quais resultados, aprendizados e evidências obteve ao longo do programa |
| 2 | Qualidade da evidência de cliente | Se há evidências consistentes de interação com clientes, testes, feedbacks e necessidades reais |
| 3 | Refino da proposta de valor | Se há clareza sobre o problema, a solução e o valor entregue |
| 4 | Equipe | Capacidade técnica, competências complementares, engajamento e dedicação |
| 5 | Prontidão para o próximo estágio | Maturidade e preparo para avançar rumo à tração e à escala |

Cada nível da escala (1 Insuficiente a 5 Excelente) tem uma descrição no formulário, pensada para fintechs em fase de MVP e início de operação.

## Como a nota é calculada

- **Nota da avaliação** = média ponderada das cinco notas × 2 (escala 0 a 10). O padrão é 20% para cada critério, porque o edital não fixa pesos.
- **Nota da banca** = média das avaliações completas da startup.
- **Nota final** = nota da banca. Se você definir um peso para o *desempenho no ciclo* (item 17.3), entra também a nota do ciclo informada na aba Startups.
- **Elegível para indicação**: pelo menos 3 avaliações, nota final ≥ 7,0 e nenhum critério com média abaixo de 2,5.
- **Divergência alta**: desvio-padrão entre avaliadores acima de 1,5 ponto. Serve para a banca discutir o caso.

A situação é indicativa. A indicação ao Fintech Factory Scale é deliberação da banca (item 17.3). Pesos e limites são editados na aba **Config** da planilha.

## Instalação (cerca de 10 minutos)

Enquanto `API_URL` estiver vazia em `config.js`, o site fica em **modo demonstração**. Para sair dele, siga os passos abaixo.

### 1. Planilha e script

1. Crie uma planilha nova no Google Planilhas (por exemplo, "Banca Fintech Factory 2026").
2. Abra **Extensões > Apps Script**, apague o conteúdo de `Código.gs`, cole todo o arquivo [`apps-script/Code.gs`](apps-script/Code.gs) e salve.
3. Volte à aba da planilha e **recarregue a página**. Aparece o menu **Banca**.
4. Use **Banca > Configurar planilha (primeira vez)** e autorize o acesso quando o Google pedir. Se o menu não fizer nada na primeira vez (só pediu autorização), clique de novo.
5. Quando pedir, digite o **token da coordenação** e depois o **token dos avaliadores**. Eles ficam guardados nas propriedades do script, fora da planilha e fora deste repositório. Para trocar depois: **Banca > Definir token da coordenação** ou **Banca > Definir token dos avaliadores**.
6. Foram criadas as abas **Startups**, **Avaliacoes**, **Ranking** e **Config**.

### 2. Publicar o script como App da Web

1. No Apps Script: **Implantar > Nova implantação**. Em tipo, escolha **App da Web**.
2. **Executar como:** Eu. **Quem pode acessar:** Qualquer pessoa.
3. Clique em **Implantar** e copie a URL que termina em `/exec`.

Se mudar o código depois, use **Implantar > Gerenciar implantações > editar (lápis) > Versão: Nova versão** para manter a mesma URL.

### 3. Ligar o site à planilha

Edite `config.js` neste repositório (pelo GitHub, ícone de lápis):

```js
window.BANCA_CONFIG = {
  API_URL: "https://script.google.com/macros/s/SEU_ID/exec",
  PLANILHA_URL: "https://docs.google.com/spreadsheets/d/SUA_PLANILHA/edit"
};
```

`PLANILHA_URL` é opcional e só gera um botão "Abrir planilha" para a coordenação. A planilha continua privada.

### 4. Publicar no GitHub Pages

Em **Settings > Pages**, escolha *Deploy from a branch*, a branch `main` e a pasta `/ (root)`.

## Uso

- **Avaliadores** entram com **nome completo**, **empresa/organização** e o **token dos avaliadores**, enviado pela coordenação. Usando o mesmo nome e empresa (maiúsculas e acentos não importam), voltam às próprias notas em qualquer aparelho.
- **Coordenação** entra em *Acesso da coordenação* com o token. Ela vê o **Consolidado da banca** (ranking, notas individuais, download em Excel) e a aba **Configurar**, onde cadastra e remove soluções, informa a nota do ciclo e altera pesos e regras. Tudo é gravado na planilha.

## Segurança e privacidade

- Os tokens (coordenação e avaliadores) nunca ficam no site nem no repositório: só o script da planilha os conhece. Depois de 15 tentativas erradas, o acesso fica bloqueado por 10 minutos.
- O token dos avaliadores é o mesmo para toda a banca. Quem tem o token e digita exatamente o nome e a empresa de outro avaliador consegue ver e alterar as notas dele. Para uma banca fechada isso costuma bastar; se precisar de mais controle, dá para voltar ao modelo de códigos individuais.
- As notas ficam na sua conta Google. O site no GitHub não guarda nenhum dado, só a página.
- Enquanto a planilha não responde, as notas ficam guardadas no navegador do avaliador e são reenviadas na próxima tentativa.

## Estrutura

```
index.html            site (formulário, consolidado e exportação para Excel)
config.js             URL do App da Web e da planilha
apps-script/Code.gs   script da planilha Google (API, ranking, menu, instalação)
assets/               logo Fintech Factory Develop, logos Badesul e Capital Hub, fundo
```
