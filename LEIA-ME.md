# Quiz ao vivo 🎮 — quiz ao vivo para formações

O formador controla o ritmo no ecrã/projetor e os alunos respondem no telemóvel (entram pelo QR code).
No fim há uma **grelha com todas as perguntas, a resposta correta e o que cada aluno respondeu**, que podes exportar para Excel ou imprimir em PDF.

## 1. Instalar (uma vez)
Precisas do [Node.js](https://nodejs.org) (versão 18 ou mais recente). Na pasta do projeto:

```bash
npm install
```

## 2. Arrancar
```bash
npm start
```
**Palavra-passe do formador:** não há nenhuma por omissão. No primeiro arranque é gerada uma aleatória (ex.: `9a6e-zq85-5mgs`), que aparece no terminal e fica guardada em `data/palavra-passe-formador.txt`.
Para usares a tua (mínimo 8 caracteres):
```bash
HOST_PASSWORD=aMinhaPassSegura npm start
```
No Windows (PowerShell): `$env:HOST_PASSWORD="aMinhaPassSegura"; npm start`
No Windows (Linha de Comandos / cmd): `set HOST_PASSWORD=aMinhaPassSegura` e depois `npm start`

**Se o servidor fechar a meio** (janela fechada, portátil a dormir), volta a correr `npm start`: a sessão que estava a decorrer é retomada e os telemóveis voltam a entrar sozinhos. Uma pergunta que estava aberta fica fechada (avanças para a sondagem como sempre).
Se `data/db.json` ficar estragado (ex.: editado à mão com um erro), a app **não arranca** e diz porquê, em vez de o substituir — corrige-o ou repõe uma cópia.

Segurança:
- A palavra-passe nunca vai no endereço das páginas (só em cabeçalhos), por isso não fica no histórico do browser.
- As tentativas de palavra-passe de cada computador são vistas uma de cada vez, com 1,5 s de espera depois de cada erro (menos de 1 por segundo, mesmo atacando em paralelo). O teu computador nunca fica à espera por causa de outro, por isso ninguém te consegue bloquear.
- Um pedido forjado (de quem quer que seja) nunca deita o servidor abaixo: recebe "Pedido inválido".
- **Sessão do formador:** a palavra-passe só é enviada no login; depois o painel usa um código de sessão aleatório que expira em 12 horas (se o servidor reiniciar, voltas a escrever a palavra-passe).
- **Injeção de código (XSS):** além de todo o texto dos alunos aparecer só como texto, o browser só corre o código dos ficheiros da app (política de segurança de conteúdo); código injetado é recusado e nada pode ser enviado para outros sites. Imagens de perguntas só da própria app (as que carregas no editor).
- **Quem tenta esgotar o servidor:** cada computador tem limites de pedidos por segundo, de ligações abertas e de mensagens por ligação, folgados para uma turma inteira atrás do mesmo router. Corpos grandes só depois de confirmar o formador; pedidos deixados pendurados de propósito são fechados; fotografias têm de ser mesmo imagens. Testado: com um atacante a fazer 250 mil pedidos, 400 ligações, rajadas de mensagens e pedidos pendurados, uma turma de 30 continuou a responder em ~20 ms.
- **Ataques em grande escala (DDoS com milhares de computadores)** não se travam dentro de uma app: na rede da sala não há exposição à internet; pela internet, usa o túnel da Cloudflare, que absorve esse tipo de ataque antes de chegar ao teu computador.
- No Excel, respostas que começam por `=`, `+`, `-` ou `@` ficam como texto (não viram fórmulas).
- Os alunos nunca recebem a resposta correta, a pontuação, o nº de certas nem a posição da pergunta em curso antes de mostrares a resposta correta.

- **Formador:** http://localhost:3000/host.html
- **Alunos:** o endereço que aparece no QR code

## 3. Preparar
1. **👥 Alunos** — adiciona nome + fotografia (um a um, várias fotos de uma vez em que o nome do ficheiro passa a ser o nome, ou uma lista de nomes colada).
2. **📝 Questionários** — cria primeiro um **curso** (ex.: "Técnico de Vendas") e depois os questionários desse curso (cada curso pode ter vários, ex.: "Módulo 1", "Avaliação final"). Um questionário pode mudar de curso no editor; um curso só pode ser apagado quando já não tiver questionários.
   Cada pergunta tem um **tipo** (escolhe no topo da pergunta), tempo próprio e imagem opcional (no telemóvel, quando a imagem fica pequena, aparece «🔍 Toca na imagem para a ver em grande»: abre no tamanho real, desliza-se para ver o resto e fecha-se no ✕ — útil para ler uma fórmula ou um email numa captura de ecrã):
   | Tipo | Como se responde | Correção |
   |---|---|---|
   | **Escolha múltipla** | 2 a 6 opções (A–F); com opções longas ficam uma por linha, com a letra à esquerda, para caberem num telemóvel pequeno | uma ou mais corretas |
   | **Verdadeiro / Falso** | dois botões | marcas qual é a certa |
   | **Completar espaços** | a frase tem espaços; o formando toca num espaço (fica realçado a amarelo) e depois na palavra, ou arrasta a palavra para o espaço (o espaço mais perto acende antes de largar, não é preciso acertar em cheio). **Para corrigir**, toca no espaço errado e depois na palavra certa: a nova substitui a antiga. Arrastar de um espaço para outro troca as palavras; tocar duas vezes num espaço, ou arrastá-lo para fora, limpa-o | cada palavra certa entre `[[ ]]`, ex.: `A capital é [[Lisboa]].` + palavras extra para baralhar (também podem ser números ou símbolos, como `[[=]]` ou `#`). Pontos proporcionais às palavras certas |
   | **Resposta livre** | escreve o texto | **validada sempre por ti, uma a uma**, nos resultados; tem de ter uma **resposta de referência** (obrigatória), que aparece na lista de soluções e quando validas |
   | **Escala 1–5** | botões 1 a 5 (com legenda opcional) | opinião: sem resposta certa nem pontos; mostra a média |
   | **☁️ Nuvem de palavras** | escreve 1 a 3 palavras (escolhes quantas) | a nuvem cresce **em direto** no projetor: as palavras ficam espalhadas à volta do centro, a mais escrita fica ao meio e cada palavra cresce (com animação) à medida que mais pessoas a escrevem (maiúsculas e acentos não contam: "Confiança" = "confianca"). Sem resposta certa nem pontos |
   | **🔢 Ranking de opções** | toca nas opções pela ordem (1º, 2º, 3º…); tocar numa numerada tira-a; a última entra sozinha | **com "ordem certa"**: escreves as opções pela ordem correta, os formandos veem-nas baralhadas e ganham pontos por cada posição certa (ex.: "3 de 5 no lugar certo"). **Sem ordem certa** é uma opinião (prioridades, temas preferidos): o projetor mostra a ordem média da turma. Com ordem certa, na resposta certa aparecem também a explicação e, se alguém errou, a **ordem certa** completa |
   | **🔤 Letras baralhadas** | vê as letras baralhadas e toca nelas pela ordem para formar a palavra (tocar numa casa devolve a letra) | a pergunta é a **pista**; escreves a palavra (pode ter duas, ex.: "pós venda"). O projetor mostra as mesmas letras baralhadas. Acentos e maiúsculas não contam |
   | **✏️ Palavras cruzadas** | grelha + pistas: toca numa pista (ou numa casa) e escreve a palavra; as letras aparecem na grelha. **Vão preenchendo aos poucos:** cada palavra fica guardada sozinha assim que está completa (e o que está a meio, quando param de escrever), sem «Enviar» e sem bloquear; para **mudar uma palavra**, tocam nela (fica toda selecionada) e escrevem por cima. Podem continuar e corrigir até as respostas fecharem; se o telemóvel recarregar, as palavras voltam | escreves as **palavras e as pistas** e a grelha **monta-se sozinha** (pré-visualização no editor; se à primeira alguma palavra ficar de fora, experimenta outras ordens até caberem todas, e avisa se mesmo assim alguma não cruzar). Pontos por cada palavra certa (ex.: "3 de 5"); com pontos por rapidez, cada palavra conta a partir da hora em que ficou certa (acrescentar ou reescrever palavras nunca tira pontos às que já estavam certas). No fim carregam em **✅ Terminei** (se faltar alguma palavra, o telemóvel pergunta se querem terminar assim); mesmo depois disso, **uma palavra errada corrige-se** até as respostas fecharem — e quem muda uma palavra volta a ficar «a preencher» até carregar outra vez em «Terminei». Durante a pergunta, o ecrã mostra quantos **terminaram** e quantos ainda estão **a preencher**; no modo por tempo só fecha antes do fim quando todos tiverem carregado em «Terminei» (ter a grelha toda preenchida não chega: podem estar a corrigir uma palavra). Em equipas com **representante**, só ele escreve e os colegas veem no telemóvel a grelha da equipa a encher, para ajudarem. No projetor aparece a grelha com as pistas (no ecrã de projeção, as casas e as pistas encolhem até caberem no ecrã) e, na resposta, a grelha resolvida e quantos acertaram cada palavra |
   | **🟩 Adivinha a palavra** | escreve palavras com o mesmo nº de letras no teclado do jogo; cada letra fica **verde** (sítio certo), **laranja** (existe noutro sítio) ou **vermelha** (não existe) | escolhes a palavra secreta (3 a 14 letras) e o nº de tentativas (3 a 8). Mais pontos com menos tentativas (tudo à 1ª, metade na última). A palavra **nunca vai para o telemóvel**: cada tentativa é avaliada no servidor. No projetor vês o quadro de cada um só com as cores (sem letras) e, no fim, em que tentativa acertaram Opcional: uma **💡 dica escondida**, que só aparece no telemóvel de quem falhar 3 tentativas (o número escolhe-se) e no projetor quando ninguém acertou ao fim dessas tentativas; na importação rápida, uma 3.ª linha `dica: …` |
   | **🥔 Batata quente** (jogo em grupo) | só o **representante da vez** escreve uma palavra do tema (o representante roda pelos membros do grupo, de forma equilibrada); os colegas veem de quem é a vez e ajudam | escreves as **rondas**: um tema e as palavras aceites, separadas por vírgulas (acentos, maiúsculas e plural não contam; `a/b` são alternativas). Palavra aceite: o grupo ganha pontos (mais quanto mais tempo faltar para rebentar) e a batata passa ao grupo seguinte. O **rastilho nunca volta ao início**: está desenhado na própria batata, com uma faísca que vai descendo; a batata tem cara e vai ficando preocupada (a suar) e depois em pânico, treme e aquece quando falta pouco. Quando rebenta, a batata vem para o centro do ecrã, cresce e explode (clarão, bola de fogo, pedaços, fumo e «BUM!», com estrondo); nos telemóveis aparece a mesma explosão, mais pequena. Quando rebenta, o grupo que a tem perde pontos (nunca abaixo de 0) e começa a ronda seguinte. Palavras repetidas não contam; palavras boas que não estavam na lista aceitam-se no projetor (✔ Aceitar). Funciona com equipas (sem equipas, cada formando joga por si). Não entra no ⏳ Tempo total nem na 🎓 Avaliação final: aí fica de fora sozinha. Cada ronda pode ser de **palavras do tema**, de **perguntas com resposta escrita** (`Pergunta = resposta aceite = explicação`) ou de **perguntas de escolha múltipla** (`Pergunta = opção certa | errada | errada | errada = explicação`: escreve a certa em 1.º; no jogo aparecem baralhadas, e quem responde toca numa opção. Uma errada fica riscada e o grupo espera 3 s antes de tentar outra, com o rastilho a arder; se rebentar, o grupo seguinte recebe a mesma pergunta com as opções todas) |
   | **🪢 Jogo da forca** | escolhe letras no teclado do jogo; a cada letra errada o boneco perde uma peça (chapéu, braços, pernas…), em versão divertida; quem acerta fica como estava (sem as peças que perdeu), feliz e a saltar | escreves a palavra (pode ter duas, separadas por espaço ou hífen: «palavra-passe» aparece como 7 + 5 letras; acentos não contam) e os erros permitidos (4 a 10). A palavra nunca vai para o telemóvel. Mais pontos com menos erros. No projetor aparece o boneco de cada formando (sem letras). **Com imagem** (ex.: um sinal de segurança), a imagem é a pista: no telemóvel fica ao lado do boneco e no projetor ao lado da palavra |
   | **🔢 Adivinhar um número** | escolhe um número numa barra (ou com − / +); começa em "?" para não dar a resposta de bandeja | defines mínimo, máximo, resposta e passo. Em cheio ganha tudo; perto ganha parte (menos quanto mais longe). No projetor vês quantos escolheram cada número e a média |
   | **🔗 Correspondência** | para cada item toca na letra da opção certa (cada letra só pode ser usada uma vez; o último liga-se sozinho) | escreves os pares (2 a 6): item → opção certa. As opções aparecem baralhadas e os pares certos **nunca vão para o telemóvel**. Pontos por cada ligação certa |
   | **🎯 Encontrar na imagem** | toca no sítio da imagem e confirma | carregas a imagem e **arrastas por cima dela** para marcar a zona certa (retângulo verde). A zona nunca vai para o telemóvel. No fim, o projetor mostra onde cada um tocou (verde = dentro, vermelho = fora) No projetor não aparecem os toques de cada um (com muita gente tapavam a imagem): na resposta certa aparecem as zonas certas, numeradas, e quantos encontraram cada uma |

   Podes colar várias perguntas de uma vez em texto (uma por bloco, separadas por linha em branco):
   ```
   Qual é a capital de Portugal? [20s]
   Porto
   *Lisboa
   Coimbra

   O sol é uma estrela.
   *Verdadeiro
   Falso

   A capital de Portugal é [[Lisboa]] e fica junto ao rio [[Tejo]].
   Porto, Douro, Mondego

   Dá um exemplo de escuta ativa. [livre]
   *Ouvir com atenção e mostrar que se percebeu

   Diz uma cor da bandeira. [livre]
   *verde ou vermelho      (resposta de referência, obrigatória)

   Gostaste da formação? [escala]
   1=Nada
   5=Muito
   
   O que faz um bom vendedor? [nuvem]

   Ordena as etapas da venda [ordenar]
   Preparação
   Abordagem
   Fecho

   Que tema queres aprofundar? [ranking]
   Negociação
   Objeções
   Pós-venda

   Quem compra o produto? [letras]
   Cliente

   Palavras cruzadas: vendas [cruzadas]
   Cliente = Quem compra
   Fecho = Fim da venda
   Valor = Benefício percebido

   Benefício que o cliente percebe [adivinha]
   Valor
   ```

**🕶️ Questionário anónimo:** no editor, liga **Respostas anónimas** (ex.: inquéritos de satisfação). Ao abrir a sala aparece o aviso e não é preciso escolher formandos. Os formandos entram só com o QR code e carregam em **Entrar** — sem nome nem fotografia; cada telemóvel aparece como "Anónimo #código". A app não guarda nomes, fotos nem qualquer ligação à lista da turma, por isso ninguém (nem tu) sabe quem respondeu o quê. Não há ranking, pódio nem fotos de quem respondeu; a grelha, as fichas, o Excel, a validação das respostas livres e a lista de soluções funcionam por participante anónimo.

**📋 Lista de soluções:** em Questionários, o botão **📋 Soluções** de cada questionário mostra todas as perguntas com a resposta correta **destacada a verde**: todas as opções (a correta marcada), a frase completa nos espaços, a resposta de referência das respostas livres e a escala 1–5 com as legendas. Podes **imprimir / guardar PDF** ou descarregar em **Word** (A4 vertical).

**🙋 Alunos sem registo.** Não é obrigatório registar os alunos antes. Ao abrir a sala, a opção **"Deixar entrar quem não está na lista"** vem ligada.

Com ela ligada, pode abrir a sala sem alunos registados ou sem marcar ninguém. Quem entra:
- **Não está registado:** escreve o nome no telemóvel e pode tirar a fotografia.
- **Está registado mas não foi marcado:** entra com a ficha dele, incluindo a fotografia.
- **Nome já usado por outra pessoa:** é-lhe pedido o apelido.

Nos resultados, quem não estava marcado aparece como "(extra)". Se a desligar, só entram os alunos marcados.

**🔁 Voltar ao lugar sem código.** Se um formando fechar o browser, mudar de app ou abrir o QR code noutra aplicação, basta escrever outra vez o nome: volta ao seu lugar, com os pontos e as respostas. Isto só não acontece se o outro telemóvel ainda estiver com a app à vista; nesse caso aparece "já está ligado noutro dispositivo" e ninguém tira o lugar a quem está a jogar. O código de reentrada (👥 Alunos) continua disponível, também no diapositivo do PowerPoint.

**📱 QR code em todas as perguntas.** Durante as perguntas e os resultados aparece um QR code pequeno no canto de baixo à esquerda, ao lado dos botões, com o código da sessão, para quem saiu ou chegou atrasado. Nem ele tapa as opções nem a barra o tapa a ele: o palco guarda-lhe o lugar. Liga-se e desliga-se no interruptor **QR** da barra de baixo, também no diapositivo.

**A barra de baixo nunca tapa a atividade.** A barra dos botões tem a altura que precisar (uma fila ou duas, conforme o ecrã) e o palco reserva-lha sempre. No painel do formador, se a atividade não couber por cima da barra (ecrã pequeno, texto comprido, muitos quadrados), encolhe até caber, como no diapositivo, mas nunca abaixo de 70 % para continuar a ler-se bem. Se nem assim couber (janela muito pequena, palavras cruzadas grandes, listas compridas), desliza-se a página: no fim vê-se tudo, sem nada atrás da barra nem do QR.

> **Nomes parecidos.** Se na turma houver um "Rui" e um "Rui Santos", quem escreve "Rui Santos" entra sempre como Rui Santos (ganha o nome mais completo). Se alguém escrever só "Rui" (maiúsculas e acentos não contam) e já tiver entrado um Rui, o telemóvel explica, por baixo do campo, que já entrou um "Rui" e pede para escrever mais alguma coisa do nome (o apelido) — ou, se for o próprio e mudou de telemóvel, para pedir o código de reentrada.


**Várias certas («escolha as duas certas»):** numa escolha múltipla, marca as certas (2 ou mais) e liga **☑️ Escolher várias (todas as certas)**. No telemóvel aparece «☑️ Escolhe 2 opções»: tocam nas opções (tocar outra vez tira) e guardam. Só fica certa com todas as certas e nenhuma errada; cada errada desconta uma certa (por exemplo, numa de duas certas, uma certa e uma errada vale 0, só uma certa vale metade). Num JSON, é `"multi": true` com `"correct": [0, 2]`.

**Votação:** numa escolha múltipla, liga **📊 Votação (sem resposta certa)** para diagnósticos e opiniões ("Como faz os títulos?"). Mostra os votos, não dá pontos e ninguém fica "errado".

**Explicação:** em cada pergunta com resposta certa há um campo **💡 Explicação** (opcional). Aparece com a resposta certa, no projetor e nos telemóveis. Por exemplo: "É mito: usa-se o espaçamento antes e depois do parágrafo."

**Encontrar vários sítios na imagem:** no "🎯 Encontrar na imagem", cada arrasto acrescenta uma zona (até 8 problemas). Os formandos tocam em tantos sítios quantos os problemas e ganham pontos por cada um encontrado ("3 de 5"). Tocar num ponto tira-o. Se o mesmo problema aparece em vários sítios (por exemplo, títulos feitos à mão), as zonas desse problema contam como um só; isso define-se no ficheiro JSON com `"g"` (veja o exemplo `exemplos/formatacao-votacoes-quizzes.json`).

**Sessões prontas a importar: `exemplos/sessao-9.json`, `exemplos/sessao-10.json` e `exemplos/sessao-11.json` (apresentações de diapositivos: votação, quizzes, «o que está mal neste diapositivo?» com imagem, mitos e factos, palavras cruzadas por equipas ou letras baralhadas, adivinha a palavra com dica às 3 tentativas e quiz final), pela ordem da apresentação.** **Sessão 12: `exemplos/sessao-12.json` («Sessão 12 · Arquivo e gestão de documentos», 58 atividades pela ordem dos diapositivos): votação, 10 quizzes e mitos com explicação, «A palavra com cores» (PRAZO, PASTA, SÉRIE e ATALHO de reserva, atividades 6 a 9) e os jogos de revisão do diapositivo 41: 24 rondas de forca (14 a 37), 12 de palavra secreta (38 a 49), a batata quente com as perguntas da sessão (50) e 6 parágrafos para completar (51 a 56). O quiz final são as atividades 57 e 58. Nos diapositivos 21 e 41, salta de ronda em ronda com 📋 Atividades.** **Sessão 13: `exemplos/sessao-13.json` («Sessão 13 · Cópias de segurança, nuvem e dados pessoais», 59 atividades pela ordem dos diapositivos): votação (1), 8 quizzes e mitos com explicação (2 a 4 e 6 a 10), as palavras cruzadas do diapositivo 21 com 8 palavras (5) e os jogos de revisão do diapositivo 41: 24 rondas de forca (11 a 34), 14 de palavra secreta (35 a 48), a batata quente com as perguntas da sessão (49) e 6 parágrafos para completar (50 a 55). O quiz final são as atividades 56 e 57, e a opinião do diapositivo 46 são a escala de 1 a 5 (58) e a nuvem de palavras (59). A Atividade 1 do diapositivo 22 (inventário e plano 3-2-1) faz-se fora da app. No diapositivo 41, salta de ronda em ronda com 📋 Atividades.** **Sessão 14: três questionários para a mesma sessão (ver «📚 Vários questionários na mesma sessão», na parte 4).** 1.ª parte: `exemplos/sessao-14.json` («Sessão 14 · RGPD e proteção de dados», 42 atividades pela ordem da apresentação): a votação do diapositivo 4 (1), os 4 quizzes e os 3 mitos ou factos dos diapositivos 9 a 27, com as explicações (2 a 8), e os jogos do RGPD do diapositivo 32: 20 rondas de forca (9 a 28), 9 de palavra secreta, com a dica à 3.ª tentativa falhada (29 a 37), a batata quente com 15 perguntas (38), as palavras cruzadas com 12 pistas (39) e 3 textos para completar (40 a 42). No diapositivo 32, salta de jogo em jogo com 📋 Atividades. Nas cruzadas, a grelha é a que a app monta: os números e as direções podem não ser os da lista. 2.ª parte: `exemplos/sessao-14-revisao.json` («Sessão 14 · Revisão de todos os temas (UC 00294)», 38 perguntas, duas por cada um dos 19 temas: 15 de verdadeiro ou falso, 14 de escolha múltipla, 4 palavras secretas com as duas dicas à vista na pergunta, 2 de correspondência, 1 de ordenar, 1 de completar espaços e 1 de encontrar na imagem, o «C · Restaurar» no Lixo do Google Drive, com a imagem `exemplos/revisao-lixo.png` dentro do ficheiro). A revisão já vem em 🎮 Manual, com sondagem, resposta certa e quem respondeu. 3.ª parte: `exemplos/sessao-14-avaliacao.json` («Sessão 14 · Avaliação final (UC 00294)», 35 perguntas: 5 de verdadeiro ou falso, 4 palavras secretas, 16 de escolha múltipla — 6 com a imagem (o diapositivo, o email para 180 clientes, a fórmula SOMAR, a pasta do Drive, a lista de clientes e o «Acesso geral» ao partilhar uma fatura; as letras A a D das imagens são as das opções) —, 5 de correspondência, 3 de completar espaços e 2 de ordenar; as imagens vão dentro do ficheiro e estão também em `exemplos/avaliacao-*.png`). A avaliação já vem como 🎓 **Avaliação final de 30 min**: cada formando responde no telemóvel ao seu ritmo e pode voltar atrás e mudar as respostas até o tempo acabar; no fim vê a nota de 0 a 20 (se quiseres: és tu que decides, em 🎓 Mostrar notas) e as respostas certas, sem pódio nem lugares. Para mudar os minutos, muda-os na janela do 📚 antes de abrir. Nas palavras secretas escreve-se sem acentos (VERSOES, PLAGIO) e, no fim, aparece a palavra certa (VERSÕES, PLÁGIO). Na sessão: abre a 1.ª parte e, no intervalo, carrega em **📚 Questionário** → Revisão; no fim, **📚 Questionário** → Avaliação final e, quando estiverem todos prontos, **Começar**. **SHT em inglês: `exemplos/sht-ingles.json` («Health and Safety at Work · Extra quiz and word games», 60 atividades: 24 perguntas de escolha múltipla, cada uma com uma explicação curta em inglês que aparece com a resposta certa; duas palavras cruzadas de 8 palavras cada, «Protection and signs» e «Risks and accidents», porque a app aceita até 15 palavras e 5 min por grelha; 16 rondas de adivinha a palavra com as mesmas palavras, com 6 tentativas e 2 min cada, e a pista escondida até à 3.ª tentativa falhada; e 18 rondas de forca com palavras novas, como DEFIBRILLATOR ou FIRST AID KIT, com a pista como pergunta, 7 erros e 2 min cada. Nos jogos de palavras, quando se revela a palavra aparece a explicação: na adivinha é a pista, na forca é uma dica de segurança. O formador escolhe quantas rondas faz: em 📋 Atividades salta para a que quiser).** **SHT em inglês, sessões 1 e 2: `exemplos/sht-ingles-sessoes.json` («Safe Work Challenge · Sessions 1 and 2», 53 atividades em inglês, todas com uma explicação curta que aparece com a resposta certa). Sessão 1 (manhã) = atividades 1 a 20: perguntas 25 a 38 e 6 rankings. Sessão 2 (tarde) = atividades 21 a 53: perguntas 39 a 53, 4 rankings e os jogos com sinais de segurança: 4 rondas de «Sign hunt» (tocar nos sinais certos numa grelha de 10 sinais sem legenda) e 10 rondas de forca «Name this sign» (o sinal é a pista). Os rankings dão pontos pela ordem certa e aparecem baralhados no telemóvel. As 14 imagens vão dentro do ficheiro e a app guarda-as ao importar. De manhã, depois da atividade 20, carrega em «Terminar»; à tarde, abre a sala com o mesmo questionário e, em 📋 Atividades, salta para a atividade 21 (funciona também na sala de espera). As imagens dos sinais estão em `exemplos/sinais/`.** **Exemplos prontos: `exemplos/excel-s9-*.json` (Excel, sessão 9: batata quente com perguntas, adivinha, letras baralhadas, forca e cruzadas) ·** `exemplos/formatacao-votacoes-quizzes.json` (15 perguntas: votações, mito ou facto, os 5 problemas, quiz final) e `exemplos/formatar-documentos.json` (8 perguntas sobre formatação de documentos, com todos os tipos novos). Em ❓ Questionários → **Importar JSON** no curso que quiseres. A imagem da pergunta 3 é `exemplos/regulamento-ferias.png`, com a zona do parágrafo cinzento já marcada; para usar outra, edita a pergunta, remove a imagem, carrega a tua e marca a zona.

**Escala:** pode ser de **1 a 5** ou de **1 a 10** (escolhe-se na pergunta).

**🎓 Avaliação final:** ao abrir a sala (ou na janela do 📚 Questionário), liga **"🎓 Avaliação final"**. Só escolhes três coisas:
- **⏳ Tempo para responder a tudo**, em minutos. Cada um responde ao seu ritmo e pode voltar atrás, rever e mudar as respostas até o tempo acabar.
- **Mostrar a nota** a cada formando no fim (ou não), na escala que escolheres:
  - **0 a 20 valores**;
  - **0 a 100 %**;
  - **qualitativa**: Insuficiente (menos de 50 %), Suficiente (50 a 69 %), Elevado (70 a 89 %) ou Excelente (90 % ou mais).
- **Mostrar as respostas certas no fim** (ou não). Com as respostas certas, o telemóvel diz também quantas acertou (por exemplo, «✅ 18 de 23 respostas certas»).

O resto já vem certo para uma avaliação, e as outras opções desaparecem da janela:
- **Sem pódio, sem lugares, sem pontos e sem classificação.** No fim, o projetor e o painel mostram «🎓 Avaliação terminada!» e cada telemóvel mostra só a nota e/ou as respostas certas, conforme escolheste.
- Sem equipas, sem sondagem e sem pontos por rapidez; as perguntas vêm pela ordem do questionário.
- As escolhas ficam guardadas no questionário: da próxima vez, já vem assim. Um questionário guardado com a antiga opção «⏱ Tempo por pergunta» passa a abrir com o tempo total.

**És tu que decides se os formandos veem a nota.** A opção «Mostrar a nota» é só o ponto de partida. Durante a avaliação ou já no fim, o interruptor **🎓 Mostrar notas**, na barra de baixo do painel, liga ou desliga a nota em todos os telemóveis, na hora. Para decidir só no fim (por exemplo, depois de veres os resultados), deixa «Mostrar a nota» desligada ao abrir a sala; no fim, liga **🎓 Mostrar notas** se quiseres. Desligada, o telemóvel mostra só «Respostas enviadas!» e a lista das respostas. Tu vês sempre as notas na grelha de resultados e no Excel.

Durante a avaliação os telemóveis não mostram certo/errado. A nota é a média das perguntas com resposta certa: as meio certas contam a parte certa, e opiniões, votações e jogos ao vivo não contam. A grelha de resultados e o Excel têm sempre a coluna **Nota**. Pode juntar no mesmo questionário perguntas e jogos (cruzadas, adivinha, correspondência, encontrar na imagem…). Os jogos ao vivo, como a batata quente, ficam de fora sozinhos. Exemplo pronto: `exemplos/avaliacao-final-formatacao.json`.

**⏳ A avaliação só termina quando o tempo acaba.**
- **Não precisas de mexer em nada.** Abres a sala e carregas em **Começar**. A partir daí, a avaliação corre sozinha: cada um responde ao seu ritmo e, quando o tempo acaba, fecha sozinha nos telemóveis, no projetor e nos resultados.
  - **Quem chega atrasado** entra com o link e o nome e fica com o tempo que falta, não com o tempo todo.
  - **Podes fechar o painel** ou mudar de separador: a avaliação continua, porque o relógio é o do servidor. Ao voltar ao painel, está lá tudo.
  - **Jogos ao vivo**, como a batata quente, ficam de fora sozinhos neste modo.
  - **Telemóvel com o ecrã bloqueado** (ou que mudou de app): ao voltar, o relógio acerta-se pelo do servidor. Se a ligação ficou presa, volta a ligar sozinho. Se a hora do telemóvel estiver errada, também não faz mal.
  - **O teu computador não pode desligar-se nem adormecer:** é nele que corre o servidor. Enquanto a janela do `iniciar-online.bat` estiver aberta, o Windows já não o põe a dormir sozinho (o ecrã pode apagar-se, não faz mal). Num portátil, deixa-o ligado à corrente e não feches a tampa.
- **Só o fim do tempo fecha a avaliação** (ou tu, com **Terminar agora**). Entregar mais cedo não termina nada: mesmo que todos entreguem, a avaliação continua aberta até a contagem chegar a zero. No painel aparece «✅ Todos entregaram — podem mudar respostas até o tempo acabar».
- **Voltar a qualquer pergunta e mudar a resposta, também depois de entregar.** Até o tempo acabar, cada formando pode voltar a qualquer pergunta (pelos números no topo) e mudar a resposta. O telemóvel mostra a resposta que ficou guardada; muda-se e guarda-se outra vez. Isto vale para escolha múltipla, verdadeiro/falso, completar espaços, ordenar, correspondência, encontrar na imagem, adivinhar o número, resposta livre, nuvem, escala, letras baralhadas e palavras cruzadas.
- **O relógio está sempre à vista.** A contagem decrescente fica fixa no topo do telemóvel: a deslizar uma pergunta comprida (palavras cruzadas), a escrever, com uma imagem ampliada, no resumo e no ecrã «Entregue». Os avisos aparecem em baixo, para não taparem o relógio. Quando falta 1 minuto, o telemóvel avisa (e vibra). No projetor e no painel, o relógio também fica fixo no topo.
- **Nada se perde (sincronização):**
  - Cada resposta fica logo guardada no telemóvel e segue para o servidor, que a grava em disco no mesmo instante.
  - **Guarda-se sozinha:** pouco mais de 1 segundo depois de parar de mexer, ao mudar de pergunta, ao sair da app e mesmo antes de o tempo acabar. O botão «💾 Guardar» continua lá, mas não é preciso.
  - **Muda-se de pergunta pelos números em cima** (não há setas «Anterior» / «Seguinte»). Ao tocar noutro número, o que está no ecrã fica guardado, mesmo sem carregar em «💾 Guardar».
  - **Uma resposta a meio também fica guardada** (por exemplo, completar espaços com um espaço por preencher, ou correspondência com só alguns itens ligados): conta o que estiver certo e a pergunta aparece como 🟠 Incompleta. Ao voltar à pergunta, aparece como estava, mesmo depois de recarregar a página ou mudar de telemóvel. (Só o ranking a meio continua a ficar apenas no telemóvel até estar todo ordenado.)
  - **Sem rede:** aparece «📵 Sem ligação» por baixo do relógio, mas dá para continuar a responder (menos a palavra secreta e a forca, que precisam de rede: o telemóvel avisa e responde-se às outras entretanto). As respostas ficam numa fila no telemóvel (não se perdem se a página recarregar ou fechar) e seguem sozinhas quando a ligação volta. Até lá, a pergunta mostra «⏳ a enviar».
  - Se a rede só voltar **depois** do fim do tempo, as respostas dadas **antes** do fim contam (até 15 minutos depois; ficam marcadas como chegadas depois). Uma resposta dada depois do fim não entra. No fim do tempo sem rede, o telemóvel avisa: «Não feches esta página». Se alguém ficou sem rede no fim, espera que a ligação volte antes de fechar a sala ou de passar a outro questionário.
  - Se escolheste mostrar a nota ou as respostas certas, só aparecem no telemóvel depois de ele confirmar que já enviou tudo (normalmente num instante). Assim, ninguém vê as respostas certas enquanto ainda pode mandar respostas.
  - **Telemóvel desligado ou trocado:** volta-se a entrar com o mesmo link e o mesmo nome (também noutro telemóvel) e está tudo lá.
  - **Servidor reiniciado** (por exemplo, fechaste a janela do `iniciar-online.bat` e voltaste a abrir): a avaliação continua onde estava, com o mesmo relógio (o tempo não para enquanto o servidor está desligado). Com o **endereço fixo**, os telemóveis voltam a entrar sozinhos. Com o endereço `trycloudflare.com`, o link muda ao reabrir: mostra o QR code novo e cada um entra com o mesmo nome e continua onde estava. Por isso, não feches essa janela durante a avaliação.
- **Palavra secreta na avaliação final:** tem sempre **10 tentativas** (mesmo que o questionário diga menos) e a **dica aparece logo**, antes da 1.ª tentativa. Para experimentar a palavra, há um botão grande **✅ OK** por baixo do teclado, que diz quantas letras faltam.
- **Palavra secreta e forca:** quem falhar pode carregar em **🔄 Recomeçar a palavra**: a mesma palavra, com tentativas novas, quantas vezes quiser até o tempo acabar. Na avaliação, a forca não mostra a palavra quando se perde. **Acertar depois de recomeçar vale metade**, porque a tentativa falhada já deu pistas (as cores, as letras que existem). Uma palavra certa fica certa. Na grelha de resultados (Excel) aparece «recomeçou (½)», e no fim o telemóvel mostra «✓ (½)».
- **O estado de cada pergunta, em lista:** ao carregar em **Entregar** (ou em **Rever e entregar ✅** na última pergunta), no ecrã «Entregue!» e no fim do tempo, o telemóvel mostra a lista de todas as perguntas, cada uma com o seu estado em cores. O topo tem um resumo (por exemplo, «7 completas · 4 incompletas · 3 não respondidas»). Até o tempo acabar, tocar numa pergunta da lista volta a ela. Os números no topo das perguntas usam as mesmas cores: verde completa, laranja incompleta, sem cor por responder.
  - 🟢 **Completa:** a resposta está guardada e toda feita. Uma palavra secreta ou forca falhada também conta como completa, porque está acabada.
  - 🟠 **Incompleta:** palavras cruzadas com palavras por preencher, «encontrar na imagem» com menos sítios do que os pedidos, palavra secreta ou forca começada (ou recomeçada) e ainda por acabar, completar espaços ou correspondência a meio, ou uma resposta a meio que ainda só está no telemóvel.
  - 🔴 **Não respondida:** ainda não há nada guardado.
- **Entregar não fecha a avaliação:** no ecrã «Entregue!» há a lista e **✏️ Voltar às respostas**. Quem volta a responder deixa de aparecer como «Entregou» no painel até entregar outra vez. O que conta são as respostas guardadas quando o tempo acaba, quer a pessoa tenha entregado quer não.
- **No fim do tempo as respostas fecham:** o telemóvel mostra «⏰ Acabou o tempo!» e depois **📋 As tuas respostas**, com o estado final de cada pergunta (o que ficou guardado). A partir daí já nada entra. Uma palavra recomeçada que ficou a meio conta como a tentativa anterior (falhada).
- **Rever cada pergunta no fim** (se escolheste mostrar as respostas certas): no fim, o telemóvel mostra os mesmos números das perguntas, agora com a cor do resultado: 🟢 verde certa, 🟠 laranja incompleta ou meio certa, 🔴 vermelho errada (cinzento sem resposta). Tocar num número mostra essa pergunta como estava no teste, só para ver: a resposta certa marcada a verde e a do formando (se errou, marcada a vermelho). Dá para ver enquanto a sessão estiver aberta; já não dá para mudar nada.

## 4. Durante a sessão
**🎮 Jogo**: escolhe o curso, o questionário e os alunos e clica em **Abrir sala**. Aparece o QR code.
Cada sala aberta tem um **código único** (ex.: `K7P4QX`), que vai dentro do QR code e aparece por baixo dele. Sem o código certo não se entra, e o código de uma sessão anterior deixa de funcionar.

**📺 Dois separadores: projeção + formador.** Na barra de baixo, **📺 Ecrã de projeção** abre um separador só com o que se projeta. Arrasta-o para o projetor e faz **duplo clique** nele: fica em ecrã inteiro e passa a ter som.
- **No ecrã de projeção** não aparecem a barra de botões, a solução antes da hora, os botões da batata quente (▶ Começar, ✔ Aceitar, ⏭ Outra pergunta), as palavras recusadas nem os avisos. As teclas também não mexem no quiz.
- **O QR pequeno também não tapa nada no ecrã de projeção:** fica no canto de baixo à esquerda e, se for preciso, a atividade encolhe um pouco para caber por cima dele (nunca abaixo de 70 %). As palavras cruzadas, que ficam ao centro, longe do QR, continuam a usar o ecrã até ao fundo.
- **No teu separador** controlas tudo: avanças, pausas, formas equipas, repetes atividades.
- **O painel 🔎 Respostas em direto** abre sozinho no teu separador e mostra quem respondeu o quê, ✓/✗, a resposta certa e quem ainda não respondeu. Na batata quente mostra as últimas tentativas (aceites e recusadas), com **✔ Aceitar** para uma palavra boa que não estava na lista. Também o podes abrir sem projeção, com **🔎 Respostas**, mas aí não projetes esse separador.
- **O som** passa a sair só no ecrã de projeção, para não se ouvir a dobrar. Quando fechas a projeção, volta ao teu separador.

Os alunos leem o QR e **escrevem o nome completo** (sem precisar de acentos nem maiúsculas). Quem é quem decide-o sempre o sistema, a partir da lista que tu registaste; o formando nunca escolhe.

Regra de identificação (nomes comparados sem maiúsculas nem acentos):
1. Usa o **primeiro nome**.
2. Se houver outro formando com o mesmo primeiro nome, usa **primeiro + último nome** (nos dois).
3. Se mesmo assim forem iguais, acrescenta **os nomes do meio**, um a um, até ficarem diferentes.

Exemplo com Ana Maria Silva, Ana Rita Silva, Ana Costa e João Gonçalves:

| Formando | Identificado por | Aceita | Não aceita |
|---|---|---|---|
| João Gonçalves | João | "joao goncalves", "João" | — |
| Ana Costa | Ana Costa | "ana costa" | "Ana" |
| Ana Maria Silva | Ana Maria Silva | "Ana Maria Silva" | "Ana Silva" |
| Ana Rita Silva | Ana Rita Silva | "ana rita silva" | "Ana Silva" |

- O nome que identifica cada formando é o que aparece nos cartões da sala e no pódio; a grelha e o Excel mostram sempre o nome completo.
- Se o nome já tiver entrado noutro telemóvel, a entrada é recusada (só volta com o código de reentrada que tu dás).
- Se o nome não estiver na lista, o formando é avisado para falar contigo: em **👥 Alunos** (barra de baixo) podes acrescentá-lo à sessão na hora.
- Na lista de alunos não é possível ter dois alunos com o mesmo nome completo.
- A lista da turma e as fotografias nunca são mostradas a quem entra.

**Fotografia (opcional, decide o formando):** depois de escrever o nome, quem ainda não tem fotografia vê "Queres pôr a tua fotografia?".
- **Tirar fotografia:** o telemóvel pede autorização para usar a câmara; a imagem aparece num quadro com um círculo para centrar a cara. Depois de tirar, aparece a foto num círculo (e no boneco) tal como vai ficar, com o botão **🔄 Repetir** ao lado. Pode **usar esta fotografia** ou **não querer fotografia**.
- **Escolher da galeria:** em qualquer passo pode, em vez disso, escolher uma fotografia já guardada no telemóvel ou no computador. Na pré-visualização tem, ao lado do círculo, **🔄 Repetir** (câmara) e **📁 Galeria** (escolher outra).
- **Agora não:** entra logo na sala de espera, com as iniciais.
- Aceita fotografias do iPhone (**HEIC/HEIF**), além de JPG, PNG, WebP e GIF; são convertidas na própria app (também nas fotos que tu adicionas na lista de alunos).
- A fotografia só é usada nesta sessão (não muda a ficha do aluno) e substitui logo as iniciais no teu ecrã.
- A câmara dentro da página só funciona em **https** (ex.: com o túnel `cloudflared`) ou em `localhost`. Numa ligação `http://` pela rede local, a app abre automaticamente a câmara do próprio telemóvel em alternativa.

Ao abrir a sala escolhes **como avançam as perguntas** (vale para o quiz inteiro):
- **🎮 Manual** — a pergunta fica aberta até tu carregares em `Fechar respostas`.
- **⏱ Por tempo** — cada pergunta tem tempo limite (o de cada pergunta ou um tempo igual para todas). Quando chega a 0 (ou todos respondem) deixa de aceitar respostas e passa sozinha para a sondagem.
- **🤖 Totalmente automático** — tudo por tempo: tempo para responder, sondagem, resposta correta e ranking (segundos configuráveis ao abrir a sala), passagem para a pergunta seguinte e pódio final. Só carregas em `Começar`. Durante o quiz tens **⏸ Pausar / ▶ Retomar**, e o botão amarelo avança logo se não quiseres esperar.

- **⏳ Tempo total (cada um ao seu ritmo)** — escolhes os minutos para o questionário inteiro. Cada formando recebe todas as perguntas no telemóvel: responde ao seu ritmo (passa sozinho para a próxima sem resposta), pode voltar atrás e mudar respostas, e pode carregar em **Entregar** (vê o estado de cada pergunta). Entregar não termina a avaliação: até o tempo acabar, todos podem voltar e mudar respostas. Quando o tempo acaba (ou carregas em **Terminar agora**), tudo fica entregue. Só carregas em `Começar`: daí até ao fim corre sozinho, sem tocares em nada (ver «Não precisas de mexer em nada», mais acima, na 🎓 Avaliação final). No projetor aparecem o relógio e o progresso de cada formando; tens **＋1 min** e **Terminar agora**. Neste modo não há sondagem, resposta correta nem ranking entre perguntas, e cada resposta certa vale 1000 pontos.

Escolhes, com duas opções independentes, se os formandos veem as respostas corretas:
- **Depois de cada pergunta** — cada um vê no telemóvel se acertou e qual era a correta. Se desligares, não há esse passo: depois da sondagem segue logo para a pergunta seguinte, e o telemóvel não mostra certo/errado nem pontuação durante o quiz.
- **Todas no fim** — no fim, cada formando vê a lista de todas as perguntas com a resposta correta e a sua, e tu tens o botão **📋 Mostrar respostas corretas** para as projetar. Se desligares, no fim o telemóvel mostra só "📨 Respostas enviadas!" e quantas perguntas respondeu.

Em qualquer caso **tu continuas a ver tudo**: liga **👁 Ver respostas corretas** na barra de baixo no teu portátil ou telemóvel (a opção correta fica marcada com ✔ na sondagem) (fica guardado só nesse dispositivo; deixa desligado no ecrã projetado) e tens sempre a grelha de resultados. Não há ranking depois de cada pergunta, porque mostraria quem acertou.
Dica: podes abrir o painel do formador ao mesmo tempo no projetor e no teu telemóvel.

**📱 Esconder as perguntas nos telemóveis** (opcional): a pergunta e as opções só aparecem no **teu ecrã**, que tem de estar projetado ou visível para todos. Nos telemóveis aparece "👀 A pergunta e as opções estão no ecrã do formador — responde aqui com a letra" e só os botões **A, B, C, D** (também no fim, a lista de respostas corretas mostra só as letras). O texto das perguntas nem sequer é enviado para os telemóveis, por isso as capturas de ecrã ficam sem conteúdo útil. No teu ecrã aparece o aviso "As perguntas só aparecem neste ecrã — mantém-no projetado". Não se aplica ao modo "Tempo total".

Escolhes se queres **mostrar a sondagem** (barras com quantos escolheram cada opção). Sem sondagem, quando as respostas fecham aparece só "🔒 Respostas fechadas" e quantos responderam; a resposta correta é destacada sem números. Podes ligar/desligar a sondagem a qualquer momento na barra de baixo.

E escolhes o **ranking**:
- **Depois de cada pergunta e pódio final** (Top 5 com bonecos a dançar);
- **Só o pódio final**;
- **Sem ranking** — não há Top 5 nem pódio, e os formandos não recebem a sua posição (só a pontuação e o nº de respostas certas).

**👥 Jogos em grupo (equipas):** ao abrir a sala liga **Jogar em equipas** e escolhe 2 a 6 equipas (Vermelha, Azul, Verde, Amarela, Roxa, Laranja).
- Cada formando entra na equipa com menos gente; o telemóvel mostra a cor da equipa e os colegas.
- Na sala de espera vês uma coluna por equipa: **🔀 Baralhar equipas** volta a distribuir toda a gente ao acaso (equilibrado) e **tocar num formando** muda-o para a equipa seguinte.
- Cada um responde no seu telemóvel. A pontuação da equipa é a **média** dos pontos dos membros, por isso é justo mesmo com equipas de tamanhos diferentes.
- O ranking entre perguntas e o pódio final passam a ser **por equipas** (mascotes com as cores da equipa a dançar e os membros por baixo). O telemóvel mostra o lugar da equipa e o seu.
- Nos resultados aparece o resumo das equipas, a equipa de cada formando na grelha e no Excel.
- **Tudo começa parado:** as perguntas com tempo abrem com o relógio parado (os formandos leem, mas ainda não respondem) e a batata quente abre a mostrar as equipas. Carregas em **▶ Começar** quando quiseres. **⏸ Pausar** / **▶ Continuar** param e retomam o tempo a qualquer momento (o tempo de rapidez só conta com o relógio a correr).
- **📋 Atividades:** lista de todas as atividades do questionário. **Ir** abre qualquer uma (para a frente ou para trás); **🔁 Repetir** (também na barra, para a atividade atual) anula os pontos que essa atividade deu e toda a gente volta a responder. Funciona mesmo depois de a sessão ter chegado ao fim, enquanto não a fechares.
- **Editar o questionário com a sessão aberta:** em 📝 Questionários, edita (por exemplo, cola atividades em ⚡ Importar perguntas de texto) e carrega em 💾 Guardar. A sessão aberta atualiza-se logo e os formandos não precisam de sair nem de voltar a entrar. As atividades novas entram pela ordem do questionário (ficam também em 📋 Atividades); as já feitas guardam as respostas e os pontos; a que está aberta no momento só muda depois de fechar; uma atividade apagada só sai se ainda não tiver sido feita. Não se aplica ao modo de tempo total.
- **Acertar as equipas à mão:** na janela 🧩 Equipas, depois de formares as equipas, toca na cor ao lado do nome de cada formando para o pôr nessa equipa. Na batata quente faz-se antes de carregar em ▶ Começar o jogo (ou com o jogo em ⏸).
- **Quem responde nas equipas (🧩 Equipas):** vale para **todas** as atividades (perguntas, votações, forca, adivinha, batata quente…).
  - **👥 Toda a gente:** cada formando responde no seu telemóvel e ganha os seus pontos; a equipa fica com a média. Na batata quente, qualquer um da equipa que tem a batata pode responder.
  - **🎤 Só o representante:** em cada atividade só responde o representante de cada equipa, e essa resposta conta para a equipa toda (todos ficam com os mesmos pontos). Escolhes o representante de cada equipa tocando no **🎤** ao lado do nome (logo na sala de espera ou em qualquer altura) e escolhes se **🔄 vai rodando** (depois de cada atividade em que respondeu, passa ao colega seguinte que está ligado) ou **📌 fica sempre o mesmo**. Os colegas veem no telemóvel "🎤 Responde Ana" (e acompanham a forca/adivinha), o representante vê "Respondes pela tua equipa" e o projetor mostra "🎤 Respondem: …".
- **Equipas a meio da sessão (🧩 Equipas, na barra de baixo e no PowerPoint):** os formandos entram uma vez e começam individuais. A qualquer momento, mesmo com uma pergunta aberta, escolhes **2 a 6 equipas** (ao acaso e equilibradas, primeiro quem está ligado), **refazes** com outro número (ou o mesmo, para baralhar) ou voltas a **🙋 Individual**. Ninguém tem de entrar outra vez: os pontos de cada um mantêm-se e o telemóvel avisa "Agora estás na Equipa Azul com…" ou "Agora respondes individualmente". Quem chega depois entra na equipa com menos gente. Durante a batata quente as equipas não mudam (espera que acabe).
- Não existe com "Sem ranking" nem no questionário anónimo.

Depois de uma pergunta de **opinião** (escala, nuvem ou ranking sem ordem certa) não aparece o Top 5, porque ninguém ganha pontos: segue logo para a próxima pergunta.

Cada pergunta passa por estes passos (o botão amarelo, ou **espaço / →**, avança):
1. **Prepara-te 3-2-1** — a pergunta aparece no ecrã e nos telemóveis, ainda sem opções.
2. **Pergunta aberta** — os alunos respondem; vês quantos já responderam.
3. **📊 Sondagem** — quantas pessoas escolheram cada opção (ainda sem dizer qual é a certa).
4. **✅ Resposta correta** — só agora cada aluno vê no telemóvel se acertou e, se errou, qual era a correta.
5. **🏆 Ranking Top 5** (opcional) — pódio de 5 lugares com bonecos a dançar com a foto de cada aluno.

No fim aparece o **pódio final animado** (do 5º para o 1º, com rufar de tambores e confettis) e o botão `Ver grelha de resultados`.

Opções que podes ligar/desligar a qualquer momento:
- **Quem respondeu**: aparecem as fotografias dos alunos em cada opção (vem desligado, porque é uma avaliação).
- **Ranking por pergunta**: mostra (ou não) o pódio Top 5 depois de cada pergunta (não aparece se escolheste "Sem ranking").

Se um aluno se enganou no nome, pode carregar em **Não sou …** no ecrã de espera (só antes de responder à primeira pergunta).
Se um aluno mudou de telemóvel: **👥 Alunos** (na barra de baixo) → **Libertar nome**. Aparece um **código de reentrada** de 6 dígitos; o aluno escolhe "Mudei de telemóvel" e escreve-o. Só com esse código volta ao seu lugar (com as respostas já dadas), e cada código só serve uma vez. Se alguém tentar adivinhar códigos (muitas tentativas erradas), os códigos pendentes são anulados e recebes um aviso — gera outro.
Se um aluno fechar o browser sem querer, volta a abrir o link e entra automaticamente com o mesmo nome.

### 📚 Vários questionários na mesma sessão
Por exemplo: os quizzes e jogos da apresentação, depois a revisão (manual, com sondagem e quem respondeu) e, no fim, a avaliação final (com o tempo total, para poderem voltar atrás e mudar respostas).
- **Na barra de baixo, 📚 Questionário** (e, no fim de um questionário, **📚 Outro questionário**) passa a outro questionário **sem fechar a sessão**. O código e o QR code ficam iguais e os formandos **não voltam a entrar**: o telemóvel avisa «📚 Novo questionário: …» e mostra a sala de espera do novo.
- **Cada questionário tem as suas opções.** Na janela escolhes, só para esse questionário, como avançam as perguntas, a sondagem, quem respondeu, o ranking, as equipas, a 🎓 Avaliação final (só o tempo, a nota e as respostas certas)… A entrada aberta e os sons ficam como estavam na sessão.
- **As opções ficam guardadas em cada questionário.** Da próxima vez que o escolheres (em «Abrir sala» ou nesta janela), já vem como o deixaste: a revisão em 🎮 Manual com quem respondeu, a avaliação final com os minutos, a nota e as respostas certas, etc.
- **Cada questionário tem os seus pontos e o seu registo em 📊 Resultados** (grelha, Excel e fichas). Na lista aparece «📚 1.º questionário da sessão K7P4QX», «📚 2.º…», e «⏸ ficou a meio» nos que não chegaram ao fim.
- **Mudar a meio:** pede confirmação. O que já foi respondido fica guardado e a atividade aberta fica «a meio». Uma avaliação a decorrer é **entregue já**, como se o tempo tivesse acabado.
- **Voltar a um questionário que já passou pela sessão:** escolhes **↩ Continuar onde ficou** (com as respostas e os pontos que tinha) ou **🔄 Começar de novo** (fica outro registo nos resultados).
- **A turma passa de um questionário para o outro**, com quem entrou sem estar na lista. Quem estava sem rede volta a entrar sozinho, já no questionário novo. Com o mesmo número de equipas, cada um fica na sua equipa; com outro número, as equipas são refeitas.
- **Questionário anónimo pelo meio:** os formandos entram outra vez (sem nome), com o mesmo código. Ao voltar a um questionário com nomes, carregam em «Entrar» outra vez (o nome já aparece escrito).
- Um questionário aberto por engano (sem perguntas feitas nem respostas) não fica nos resultados.
- Se o servidor reiniciar, a sessão volta com a lista dos questionários (no painel, escreve outra vez a palavra-passe, como sempre).
- **No PowerPoint**, os diapositivos de outro questionário fazem o mesmo (ver a parte 7).

## 5. Resultados
**Validar respostas livres (uma a uma):** quando há respostas livres aparece "❔ Há N resposta(s) livre(s) por validar" e o botão **✍️ Validar respostas livres**. Abre um ecrã com uma resposta de cada vez — pergunta, resposta modelo (e se coincide com ela), nome do formando e a resposta — com **✗ Errada** / **✓ Certa** (ou as teclas **E** / **C**), **Anterior** e **Saltar**. A pontuação e a grelha atualizam-se a cada validação; depois podes **Rever validações**. A escala 1–5 e as respostas por validar não contam para a % de acerto.

**🤖 Indício de uso de IA (só para ti):** em cada resposta livre, no ecrã de validação e no detalhe por pergunta, aparece um indicador **Baixo / Médio / Alto** com os motivos. **Não é uma prova** — nenhum sistema consegue provar que um texto foi escrito por IA — serve só para te ajudar a decidir. Junta:
- **metadados da colagem**: quando o texto é colado, a área de transferência costuma trazer também uma versão HTML com marcas da origem — a app reconhece texto copiado do **ChatGPT, Gemini, Claude, Copilot, Perplexity ou DeepSeek**, ou de uma página/app com formatação (só guarda o nome da origem, nunca o conteúdo). Em alguns telemóveis a área de transferência só tem texto simples e este sinal não aparece;
- **caracteres invisíveis** e espaços especiais no texto (frequentes em texto copiado de IA ou da web);
- sinais de comportamento registados pelo telemóvel: texto **colado** (e quanto), **saída da app** durante a resposta, texto que apareceu **sem ser digitado** (colado, ditado ou sugestão do teclado) e escrita invulgarmente rápida;
- sinais do texto: **expressões típicas** de assistentes de IA ("em suma", "é importante salientar", "desempenha um papel crucial"…), **formatação** pouco comum num telemóvel (**travessão —, meia-risca – e hífen solto entre espaços " - "**, listas, negrito; os hífenes a unir palavras, como "guarda-chuva", não contam) e comprimento muito acima do resto da turma.
O indicador não aparece nas fichas, no Excel nem aos formandos.

**Ficha individual:** carrega no nome de um formando na grelha (📄) para ver a ficha dele com todas as perguntas, a resposta correta e a resposta dada **em texto completo** (o texto da opção, a frase completa nos espaços, o número e a legenda na escala), o resultado (✓ / ✗ / parcial / por validar) e os pontos, com o total de certas e a pontuação. **🖨 Imprimir / guardar PDF** imprime-a; **🖨 Fichas de todos** junta as fichas de todos os formandos, uma por página. **⬇ Word** descarrega as fichas em Word (.docx, A4 na vertical): na grelha, **⬇ Word: fichas de todos** (uma por página); dentro da ficha de um formando, **⬇ Word** só com a dele.
**📊 Resultados** (podes filtrar por curso) → **Ver grelha**:
- Grelha aluno × pergunta, com a linha da resposta correta, ✓/✗, total de certas, % e pontos.
- Detalhe por pergunta: pergunta, opções, resposta correta e a resposta de cada aluno (com o tempo que demorou).
- Os alunos que não entraram aparecem como "Ausente"; quem entrou mas não respondeu aparece como "Sem resposta".
- **⬇ Excel (grelha)** e **⬇ Excel (detalhado)** (ficheiros CSV que abrem no Excel) e **🖨 Imprimir / PDF**.

### 📄 Teste no modelo Word (corrigenda e teste de cada formando)
Para teres o teste no teu modelo (com o cabeçalho, os logótipos e a tabela de identificação):
1. **Uma vez:** abre o teu modelo no Word e guarda-o como **.docx** (Ficheiro → Guardar como → Documento do Word). O formato antigo .doc não serve.
2. No painel, abre **📄 Teste no modelo Word** (na janela da corrigenda, nas fichas ou nos resultados da avaliação) e carrega o .docx em **Carregar modelo (.docx)**. Fica guardado para as próximas vezes (podes trocá-lo ou tirá-lo).
3. Confirma os campos: **UFCD/Módulo** (por exemplo UC00294), **Ação**, **Formador(a)** e **Data**. Ficam guardados por curso. Se deixares a **Data** vazia, usa a data da sessão (na corrigenda, a de hoje). Os outros campos do cabeçalho (Programa, Prioridade, Tipologias…) ficam como estão no modelo.
4. Descarrega:
   - **📄 Corrigenda no modelo (com as soluções):** todas as perguntas com as respostas certas marcadas a verde e a negrito (nas respostas livres, a resposta modelo). No nome do formando aparece «CORRIGENDA».
   - **📄 Testes de todos no modelo:** um .zip com um ficheiro Word por formando, com o nome, a nota (em valores, de 0 a 20) e **só as respostas que essa pessoa deu**, sem as respostas certas. Na ficha de um formando, **📄 Teste no modelo** dá só o dele.
   - A **Rubrica do Formador** fica em branco, para assinares (também digitalmente).
- As perguntas vão para a **Parte I**; as respostas livres (se houver) para a **Parte II**. A linha da cotação é escrita sozinha (cada pergunta vale o mesmo, total 20 valores).
- As imagens das perguntas entram no documento. A partir da 2.ª página, o texto começa por baixo dos logótipos do cabeçalho.

As respostas são gravadas no disco a cada resposta (`data/results/`), por isso nada se perde se o servidor for abaixo.
Os alunos, fotografias e questionários ficam em `data/`. **Faz cópia desta pasta** e apaga-a no fim da formação se não precisares dos dados pessoais (fotografias).

## 5b. Feedback anónimo da formação (separador 💬 Feedback)

Um formulário simples para avaliar a formação, **à parte dos quizzes**: sem tempo, sem jogo e sem ranking. É anónimo, ou com **nome opcional** (quem quiser escreve o nome, quem não quiser responde de forma anónima).

1. **💬 Feedback → + Novo (modelo de satisfação)** cria o **questionário de satisfação** já preenchido: 8 afirmações de 1 a 5 (1 = Discordo totalmente, 5 = Concordo totalmente) e uma resposta livre opcional («Comentários ou sugestões»), sobre os conteúdos, a clareza, as atividades e jogos, os vídeos e manuais, as dúvidas, o ritmo, o Zoom e o à-vontade com aplicações digitais, com o nome opcional. Ajusta, apaga ou acrescenta perguntas e carrega em **Guardar**.
   - **📥 Importar JSON:** traz um questionário de feedback guardado num ficheiro (ex.: `exemplos/feedback-satisfacao.json`, o modelo de satisfação com uma caixa de comentários no fim).
   - **✍️ Os formandos podem escrever o nome, se quiserem:** ligado, aparece no telemóvel o campo «O teu nome (opcional)». Desligado, é completamente anónimo.
   - Tipos de pergunta: escala de 1 a 5 (com legenda para o 1 e o 5), verdadeiro/falso, escolher uma opção, escolher várias e resposta livre.
   - Cada pergunta pode ser obrigatória ou opcional.
2. **Abrir e mostrar QR**: os formandos leem o QR code (ou abrem o link / escrevem o código de 5 letras) e respondem ao seu ritmo, no telemóvel. A contagem de respostas sobe no teu ecrã em tempo real.
   - Se fecharem a página a meio, as respostas ficam guardadas no telemóvel até enviarem.
   - Depois de enviar, o telemóvel mostra "Já respondeste" (num telemóvel partilhado há um botão para outra pessoa responder).
3. **⏹ Fechar respostas** quando terminar. Podes voltar a abrir mais tarde.
4. **📊 Resultados**: média geral, média de cada escala com gráfico de 1 a 5, percentagens das opções e a lista de comentários. Com o nome opcional, vês quantos responderam com nome e quantos de forma anónima, e o cartão **✍️ Quem escreveu o nome** com as respostas de cada um; no Excel há a coluna **Nome** («(anónimo)» para quem não o escreveu). Exporta para **Excel (CSV)** ou **Imprimir / PDF**.

**Anonimato:** sem nome (ou com o nome opcional em branco), não se pede fotografia, e não se guarda IP, dispositivo nem hora de envio. As respostas e os comentários aparecem por ordem aleatória, para não dar para adivinhar quem respondeu pela ordem de chegada. Com menos de 3 respostas aparece um aviso, porque aí pode ser fácil adivinhar.

Depois de haver respostas, só podes corrigir os textos; para mudar perguntas usa **Duplicar** (assim os resultados nunca ficam misturados).

**💬 Feedback na mesma sessão (sem QR novo):** com a sala aberta, carrega em **📚 Questionário** (ou **📚 Outro questionário**, no fim) e, em baixo, em **💬 Ou passar para o feedback**: escolhe o questionário de feedback e carrega em **💬 Enviar aos telemóveis**. Os telemóveis de quem está na sessão (e de quem entrar com o código) abrem sozinhos o feedback, anónimo como pelo link. Se estava fechado, abre-se sozinho. No painel aparece «💬 Feedback nos telemóveis». Quem voltar à página do quiz vê o botão para abrir o feedback outra vez, sem saltar sozinho. Para parar: **📚 Questionário → Parar o feedback** (ou muda para outro questionário). As respostas ficam no separador 💬 Feedback, como sempre, sem ligação aos resultados do quiz.

## 6. Pôr acessível pela internet
Se os alunos estiverem na mesma rede Wi-Fi do teu computador, o QR code já aponta para o endereço do computador nessa rede.

Para os alunos entrarem de qualquer rede (ex.: dados móveis), **arranca em modo online** — o túnel da Cloudflare liga-se sozinho e o endereço dele vai logo para o QR code:
```bash
npm run online
```
No Windows basta **duplo clique em `iniciar-online.bat`**. Este corre o script `iniciar-online.ps1`, que:
- verifica se há Node.js;
- instala o `cloudflared` sozinho, se faltar (com o winget ou, se não houver winget, descarregando-o da Cloudflare para a pasta `ferramentas\`);
- se a porta 3000 já estiver ocupada (o quiz aberto noutra janela), pergunta se a fecha;
- faz o `npm install` da primeira vez;
- liga o servidor e o túnel;
- abre o painel do formador;
- não deixa o Windows pôr o computador a dormir enquanto a janela estiver aberta (o ecrã pode apagar-se). Assim, uma avaliação de meia hora em que não tocas no computador não fica parada a meio.

Para desligar, fecha a janela. Ao fechá-la, o computador volta a poder adormecer, como antes.

Também podes abrir o `.ps1` diretamente: botão direito → **Executar com o PowerShell**. Com duplo clique, o Windows abre-o no Bloco de Notas; é por isso que existe o `.bat`.

Só da primeira vez, instala o `cloudflared` (gratuito, não precisa de conta):
```bash
winget install --id Cloudflare.cloudflared
```
O endereço `https://….trycloudflare.com` muda de cada vez que arrancas; a app trata disso (até um endereço antigo guardado é ignorado). Se o `cloudflared` não estiver instalado ou não houver internet, a app avisa e continua a funcionar na rede local.
Como o endereço muda, se fechares a janela a meio de uma atividade e voltares a abrir, os telemóveis não voltam sozinhos: mostra o QR code novo e cada um entra com o mesmo nome (continua onde estava). Durante uma avaliação, não feches a janela. Com o endereço fixo (a seguir), os telemóveis voltam sozinhos.
A palavra-passe do formador fica em `data/palavra-passe-formador.txt` (gerada no 1.º arranque; podes trocá-la por uma tua, comprida).

### Endereço fixo no teu domínio (recomendado)
Se tens um domínio na Cloudflare, o quiz pode ficar sempre no mesmo endereço, por exemplo `https://quiz.oseudominio.pt`. É gratuito e não mexe no resto do domínio (o site ou as páginas que lá tens continuam iguais).

1. Duplo clique em **`configurar-dominio.bat`** (só uma vez):
   - pede o subdomínio;
   - abre o browser para autorizares a tua conta da Cloudflare;
   - cria o túnel `quiz-formacao` e o registo DNS do subdomínio.
2. A partir daí, o **`iniciar-online.bat`** usa sempre esse endereço. O QR code fica sempre igual, por isso podes imprimi-lo ou pô-lo num diapositivo.

**Alternativa, no painel da Cloudflare:**
1. Em **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**, dá-lhe o nome `quiz-formacao`.
2. Em **Public hostname**, define:
   - Subdomain `quiz`;
   - Domain: o teu domínio;
   - Service: **HTTP** e `localhost:3000`.
3. Copia o token (ou o comando "cloudflared.exe service install …").
4. Corre o `configurar-dominio.bat` e escolhe a opção **2**.

Se o subdomínio já existir no DNS, o script avisa: apaga esse registo na Cloudflare ou escolhe outro nome. A configuração fica em `data/online.json`; apaga esse ficheiro para voltar ao endereço temporário.

## 7. Dentro do PowerPoint (suplemento)
Com o endereço fixo, o quiz pode ficar **dentro de um diapositivo**, como o Slido.

**Instalar:**
- **PowerPoint no Windows (Microsoft 365, 2016 ou mais recente):** o `iniciar-online.bat` instala o suplemento sozinho. Fecha e volta a abrir o PowerPoint da primeira vez.
- **PowerPoint na web:** no painel, em 🎮 Jogo → "📽 Usar dentro do PowerPoint", descarrega o ficheiro do suplemento. Carrega-o em **Inserir → Suplementos → Os meus suplementos → Carregar o meu suplemento**.

**Cada diapositivo do quiz tem um papel**, como no Slido:

| Papel | Na apresentação |
|---|---|
| 📱 **Entrada** | Abre a sala e mostra o QR code e quem já entrou. Põe-no no início, para os formandos entrarem logo. |
| ❓ **Pergunta** | Quando o diapositivo aparece, essa pergunta **começa sozinha**. Fechas, mostras a resposta e o ranking com o botão amarelo dentro do diapositivo. Depois passas ao diapositivo seguinte. |
| 🏆 **Pódio final** | Termina o quiz e mostra o pódio. |

**Preparar a apresentação:**
1. **Inserir → Suplementos → Os meus suplementos → Quiz ao vivo**, num diapositivo.
2. Carrega em **⚙ Escolher**: o questionário, o papel e, se for uma pergunta, qual.
   - Da primeira vez pede a palavra-passe para **autorizar este computador**. Fica autorizado 180 dias e os outros diapositivos já não pedem. Depois da palavra-passe segue logo para a escolha do questionário e da pergunta (dentro do PowerPoint nunca aparece o «Abrir sala»).
   - Na entrada escolhes também se as perguntas avançam à mão ou por tempo.
3. Repete para cada pergunta. O quiz ocupa só a caixa, por isso podes pôr o teu conteúdo à volta.

A editar a apresentação, o diapositivo mostra só uma pré-visualização (o texto da pergunta). Não abre nada nem pede palavra-passe.

**Ao começar a apresentação, cada diapositivo passa sozinho para o quiz**: não há nenhum botão para carregar em cada diapositivo e nada recarrega. Ao voltar a editar, volta à pré-visualização e desliga-se do quiz (a sessão continua aberta, e os formandos não têm de entrar outra vez). Um diapositivo com o suplemento mas sem atividade escolhida diz, na apresentação, como a escolher.

**📺 Vista de projeção nos diapositivos (por omissão):** durante a apresentação, os diapositivos mostram só o palco: QR code, perguntas, resultados e pódio. Não há botões, a solução não aparece antes da hora e não se veem as palavras recusadas da batata quente.
- **Controlas tudo no separador do formador, no navegador:** avançar, ▶ Começar, ⏸ Pausar, equipas, atividades.
- **O separador do formador sabe que o diapositivo está à vista:** o som sai só no projetor, o painel 🔎 Respostas em direto abre sozinho e aparece **📺 Som no ecrã**, para ligar ou desligar o som do projetor.
- **A pergunta de cada diapositivo continua a abrir sozinha** quando o diapositivo aparece. Se uma não abrir, usa 📋 Atividades no navegador.
- **Para voltar a ter os botões no diapositivo** (por exemplo, para apresentar sem o navegador): a editar, carrega em ⚙ Mudar e marca **🎮 Mostrar os botões do formador nos diapositivos**. Vale para todos os diapositivos deste computador.
- **Com os botões no diapositivo, a barra nunca tapa o quiz:** o palco reserva a altura que a barra tiver (uma fila, duas, um aviso comprido) e encolhe o resto para caber; o QR pequeno fica no canto, ao lado dos botões, sem tapar nada. Os botões ficam encostados à direita, longe do canto de baixo à esquerda, onde o PowerPoint mostra a sua barra (setas, caneta…) durante a apresentação. Se algum botão aparecer cortado, puxa os cantos da caixa do suplemento só até às margens do diapositivo: o que passa das margens não aparece na apresentação.

**Durante a apresentação:**
- **Só manda o diapositivo que está à vista.** Ao configurar, cada diapositivo guarda o seu identificador do PowerPoint. O PowerPoint carrega todos os diapositivos com o quiz logo no início, mas só o que está a ser mostrado abre a sala ou começa a pergunta.
- **No diapositivo de entrada** vê-se sempre o QR code e quem entrou. Não tem botão de começar: quando todos tiverem entrado, avança no PowerPoint.
- **No diapositivo de uma pergunta**, o botão amarelo faz só os passos dessa pergunta: fechar → sondagem → resposta certa → ranking. No fim aparece "➡ Avança para o diapositivo seguinte".
- As setas e o espaço ficam para o PowerPoint.
- **Cada diapositivo fica ligado ao seu sítio quando carrega em ⚙ Mudar → Guardar nesse diapositivo.** A pré-visualização mostra "📍 Ligado ao diapositivo N". Se o número não for o do diapositivo, volte a guardar. Depois de copiar um diapositivo com o quiz, guarde a cópia também.
- **Se dois diapositivos estiverem ligados ao mesmo sítio**, nenhum começa sozinho e aparece um aviso.
- **Sem ligação ao diapositivo**, a pergunta não começa sozinha e aparece o botão **▶ Começar a pergunta N**.
- **Terminar, no diapositivo:** carregue duas vezes (o PowerPoint não mostra caixas de confirmação).
- **🔄 Recomeçar o quiz, no diapositivo de entrada:** se a sessão de um ensaio ficou a meio, este botão abre uma nova (dois cliques).
- **Os formandos entram pelo nome**, sem precisares de escolher alunos.
- **Voltar a um diapositivo de uma atividade já feita** mostra essa atividade (e não a seguinte), com a resposta certa; as respostas e os pontos ficam como estavam. Se a atividade tinha ficado **a meio** (avançaste de diapositivo com ela aberta), volta a abrir e quem ainda não respondeu pode responder (com tempo, fica parada até ▶ Começar). Para a fazer outra vez do zero, usa 🔁 Repetir.
- **Depois do pódio, a sessão continua a ser a mesma:** voltar à entrada ou a uma pergunta não obriga ninguém a entrar outra vez. Só passadas 3 horas (outra aula) é que o diapositivo de entrada abre uma sessão nova; antes disso, para recomeçar, fecha a sessão no navegador (ou usa 🔄 Recomeçar o quiz, com os botões do formador).
- **Ao escolher a pergunta de um diapositivo** (⚙ Mudar), cada pergunta da lista diz o tipo (escolha múltipla, votação, mito ou facto, forca, adivinha, batata quente…), e a pré-visualização também.
- **Se um diapositivo ficar em «A ligar ao quiz…»** mais de 8 segundos, volta a tentar sozinho (não é preciso reiniciar o PowerPoint).
- **Ao abrir (a editar ou a apresentar) aparece «A preparar o quiz…»** enquanto o PowerPoint carrega o Office (1 a 3 segundos). Se passar de 10 segundos, aparece um aviso (o diapositivo espera pelo PowerPoint, porque sem ele não sabe o que mostrar). A palavra-passe só é pedida num computador ainda não autorizado, uma vez (fica 180 dias). O PowerPoint usa um navegador próprio, por isso a sessão iniciada no Chrome/Edge não passa para ele. Depois da palavra-passe, a apresentar, aparece logo o QR code ou a pergunta desse diapositivo.
- **Se uma pergunta não começar sozinha**, aparece no topo o botão **▶ Começar a pergunta N**.
- **Diapositivos de outro questionário na mesma apresentação** (por exemplo, a apresentação e depois a revisão): a sessão passa para esse questionário **com o mesmo código**, e os formandos continuam dentro, sem voltar a entrar. Se o questionário atual ainda estiver a decorrer (ou já tiver gente na sala de espera), o diapositivo pergunta primeiro: **Passar para este questionário**. Se voltares aos diapositivos de um questionário que já passou pela sessão, ele continua onde ficou.
- **O PowerPoint guarda o papel de cada diapositivo dentro do ficheiro .pptx.** Num computador ainda não autorizado, só pede a palavra-passe ao começar a apresentar.
- **Entrar e sair da apresentação muitas vezes (para editar) já não bloqueia.** Só ficam ligados ao quiz o diapositivo à vista e o seguinte (este calado, para arrancar logo); os outros não recebem nada e, ao fim de 2 minutos fora de vista, desligam. Ao entrar e sair da apresentação nenhum diapositivo recarrega: passa da pré-visualização para o quiz e volta (a editar não está ligado nem pergunta nada ao PowerPoint). Cada diapositivo arranca com um só pedido ao quiz, e o computador autorizado não conta para os limites de pedidos e de ligações da turma. Se o mesmo diapositivo aparecer em duas janelas (modo de orador), só uma toca os sons.
- **Se mesmo assim um diapositivo ficar preso**, carrega em **📋 Atividades** e escolhe a atividade, ou usa o painel no navegador.

## Som
Há dois interruptores de som, nas opções ao abrir a sala e na barra de baixo durante o quiz (também dentro do diapositivo do PowerPoint):
- **🔊 Som aqui:** música e efeitos só neste computador ou projetor. Fica memorizado neste computador.
- **📱 Som nos telemóveis:** liga ou desliga os sons de todos os formandos de uma vez, mesmo a meio do quiz. O teu interruptor manda: com o som desligado, o botão do telemóvel mostra 🔇 e, se o formando tocar nele, aparece «O formador desligou o som»; ao voltares a ligar, também sai o 🔇 que o formando tenha carregado. Os telemóveis só deixam tocar som depois de um toque no ecrã: se o som parou (página recarregada, ecrã bloqueado, chamada), volta no próximo toque. No iPhone, com o interruptor de silêncio ligado, não há som.

Por omissão, a música e os efeitos são gerados pelo próprio browser (sem ficheiros nem direitos de autor). A música de cada momento pode ser trocada por playlists prontas ou pelas tuas músicas (ver **🎵 As tuas músicas e playlists**, em baixo). Liga o som do projetor; o botão 🔊 no canto liga/desliga.

O que se ouve em cada momento (no projetor):
- **Sala aberta**: música alegre de espera.
- **Prepara-te 3-2-1**: três toques de contagem.
- **Pergunta no ar**: música leve de "pensar" enquanto respondem (no modo por tempo, tic-tac nos últimos 5 segundos).
- **Tempo esgotado / todos responderam**: sininho suave (também no telemóvel dos alunos).
- **Sondagem**: notas a subir enquanto as barras e as percentagens crescem de 0% até ao valor final.
- **Resposta correta**: brilho + acorde; no telemóvel cada aluno ouve o som de certo ou errado.
- **Ranking Top 5**: aplausos e cornetas de festa, confettis e música de festa enquanto os bonecos dançam.
- **Pódio final**: rufar de tambores, fanfarra, aplausos e música de festa.

### 🎵 As tuas músicas e playlists (só no painel do formador)
O botão **🎵 Músicas** fica no topo do painel, ao lado do 🔊. Só aparece no teu painel: não está no ecrã de projeção, no diapositivo do PowerPoint nem nos telemóveis.

**Quando toca o quê.** Para cada momento escolhes o que toca:
- Momentos: **🚪 Sala de espera**, **🤔 Durante as perguntas** e **🏆 Classificação e fim** (ranking e pódio).
- **✨ Em todos os momentos** muda os três de uma vez.
- Opções:
  - **🎹 Música da app**: a de sempre.
  - **🔇 Sem música**.
  - Uma playlist: **📃 As minhas músicas** ou uma das **playlists prontas**. Toca uma música a seguir à outra.
  - Uma só música tua: repete-se.
- **🔀 Baralhar as playlists**: as músicas tocam por uma ordem ao acaso, e cada uma toca uma vez antes de se repetir. Sem isto, tocam pela ordem da lista.
- **🔊 Volume da música** (de 0 a 150%) só mexe na música. Os efeitos (contagem, sininho, aplausos) não mudam.
- A escolha fica guardada e vale para todas as sessões.

**Como toca uma playlist.**
- Quando uma música acaba, começa a seguinte. No fim da lista, volta ao princípio.
- Se vários momentos usam a mesma playlist (por exemplo, a mesma em todos), a música não para quando o quiz passa de um momento para o outro.
- Ao voltar a uma playlist, continua na música e no ponto onde tinha ficado. O mesmo acontece ao abrir ou fechar o 📺 ecrã de projeção.
- Na janela 🎵 Músicas, **▶ A tocar** mostra a música que está a tocar e **⏭ Seguinte** passa à próxima.
- Se uma música não tocar (ficheiro apagado, sem internet para a descarregar…), o quiz avisa e passa à seguinte.

**📃 As minhas músicas** é a tua playlist: todas as músicas que acrescentaste, pela ordem da lista. Muda a ordem com ↑ ↓.

**🎶 Playlists prontas.** Cinco playlists para formações:
- 🛗 **Música de elevador**: jazz suave e lounge (8 músicas).
- 👗 **Loja de roupa**: funk, disco e pop eletrónica com ritmo (9 músicas).
- ☕ **Café e bossa nova**: bossa nova e jazz descontraído (8 músicas).
- 🎉 **Festa**: animada, para a classificação e o fim (9 músicas).
- 🌿 **Calma para pensar**: leve e tranquila, para as perguntas (8 músicas).

Sobre estas playlists:
- As músicas são de **Kevin MacLeod** (incompetech.com), com a licença **Creative Commons BY 4.0**. Podem tocar-se em formações, também pagas, desde que se diga o nome do autor. Enquanto uma destas playlists estiver escolhida, a sala de espera mostra o crédito («🎵 Música: Kevin MacLeod…»).
- Não vêm com o quiz. Cada música é descarregada da internet na primeira vez que toca e fica guardada no computador onde corre o quiz. Normalmente demora um ou dois segundos. Se demorar mais de três, entretanto toca a música da app.
- **📥 Descarregar já** descarrega a playlist toda de uma vez (60 a 80 MB por playlist). Assim as músicas tocam logo, mesmo sem internet. Se a internet da sala for fraca, faz isto antes da sessão.
- **Ver as músicas** mostra a lista. **▶** ouve uma.
- O quiz guarda até cerca de 400 MB destas músicas, o que chega para as cinco. Se passar disso, apaga as que não tocam há mais tempo. Voltam a ser descarregadas quando forem precisas.

**Acrescentar músicas** (três separadores):
1. **🌐 Música livre** procura na biblioteca **Openverse** (Jamendo, Wikimedia, ccMixter, Freesound). Lá há música com licença Creative Commons ou de domínio público, gratuita e legal.
   - Escreve palavras em inglês, que dão mais resultados (piano, jazz, happy, relaxing, upbeat…).
   - **▶** ouve antes de escolher.
   - **+ Acrescentar** guarda a música no quiz, por isso toca mesmo sem internet.
   - O que quer dizer a licença:
     - **CC0 / domínio público**: livre.
     - **CC BY**: diz o nome do autor. Passa o rato pela licença para ver os créditos.
     - **NC**: só para uso não comercial.
   - Para formações pagas, marca **Só as que posso usar em formações pagas (sem «NC»)**.
   - O Openverse limita as pesquisas feitas sem conta (cerca de 1000 por dia por ligação à internet). Se aparecer o aviso, espera e volta a tentar.
2. **📁 Ficheiros teus**: MP3, M4A, OGG, WAV ou FLAC, até 30 MB cada. Podes escolher vários de uma vez.
   - Serve para música que descarregas noutros sites (por exemplo Pixabay Music, Free Music Archive ou Incompetech) ou para ficheiros que já tens.
   - O nome do ficheiro passa a ser o título. Podes mudá-lo na lista.
3. **▶️ YouTube**:
   - **Procurar no YouTube ↗** abre a pesquisa noutro separador. Copia o link do vídeo e cola-o aqui.
   - Nada é descarregado: o vídeo toca no leitor oficial do YouTube, num canto do painel (com **⏹ Parar**), e **nunca** no ecrã de projeção. Pode ter anúncios.
   - Alguns vídeos de música não deixam tocar fora do YouTube. Nesse caso o quiz avisa e passa à música seguinte da playlist (ou, se o vídeo estava sozinho, toca a música da app).

**Onde se ouve.**
- Os ficheiros (playlists prontas, música livre e os teus) tocam onde sai o som do quiz: no 📺 ecrã de projeção, se estiver aberto, como a música da app. Se não estiver, tocam no painel.
- Os vídeos do YouTube tocam sempre no painel, nunca no ecrã de projeção.
- Numa playlist, os vídeos do YouTube só tocam quando o som sai no painel. Com o 📺 ecrã de projeção ou o PowerPoint abertos, são saltados. Uma playlist só com vídeos do YouTube continua a tocar no painel.
- Numa sessão online, para os formandos ouvirem, liga a opção de partilhar o som do computador ao partilhar o ecrã (no Zoom: «Partilhar som»).

As músicas ficam guardadas na pasta `data/uploads/musica` (as das playlists prontas têm nomes começados por `pronta-`), e a lista em `data/musicas.json`.

**Nota sobre direitos.** Mesmo sem gravação, a música é tocada para os formandos. Numa formação paga, música com direitos de autor (vídeos do YouTube, ficheiros comprados) pode precisar de licença (em Portugal, da PassMúsica). A música livre sem «NC», como a das playlists prontas, evita esta questão (dizendo o nome do autor, quando a licença o pede).

## Testes
`npm test` verifica as regras de correção de todos os tipos de pergunta (respostas forjadas, ranking, adivinha a palavra, cruzadas) e, nas músicas, o reconhecimento dos ficheiros de áudio e dos links do YouTube.
