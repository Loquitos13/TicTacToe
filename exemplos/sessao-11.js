// Sessão 11 · Apresentações de diapositivos: perguntas, votações e jogos pela ordem da apresentação.
// node exemplos/sessao-11.js  → cria exemplos/sessao-11.json (um só questionário, pronto a importar)
const fs = require('fs'), path = require('path');
const img = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'diapositivo-campanha.png')).toString('base64');
const poll = (text, options, time = 60) => ({ type: 'mc', poll: true, text, options, correct: [], time });
const mc = (text, options, c, explain, time = 60) => ({ type: 'mc', text, options, correct: [c], time, ...(explain ? { explain } : {}) });
const mf = (text, c, explain) => mc('Mito ou facto? ' + text, ['Mito', 'Facto'], c, explain, 30);
const letras = (answer, hint) => ({ type: 'scramble', text: hint, answer, time: 60 });
// adivinhar a palavra com cores: a dica fica escondida e só aparece se não acertarem ao fim de 3 tentativas
const adivinha = (answer, hint, k) => ({ type: 'guess', text: `Adivinhe a palavra de 5 letras (${k} de 10)`, answer, maxTries: 6, hint, hintAfter: 3, time: 120 });

const questions = [
  // ---------- Parte 1: planear a apresentação ----------
  // votação de abertura
  poll('Numa apresentação a que assiste, o que mais o incomoda?',
    ['Diapositivos cheios de texto', 'O orador a ler os diapositivos', 'Letra pequena e cores que não se leem', 'Animações e efeitos a mais']),
  // quiz: quantos diapositivos?
  mc('Tem 5 minutos para apresentar a campanha aos clientes na receção. Quantos diapositivos faz?',
    ['15, para ter tudo', '4 a 5, uma ideia por diapositivo', '1, com todo o texto', 'Depende só do tema escolhido'], 1,
    '4 a 5, uma ideia por diapositivo: em 5 minutos não há tempo para mais.'),
  // dinâmica: o que está mal neste diapositivo? (4 problemas; o título conta para dois)
  { type: 'spot', text: 'O que está mal neste diapositivo? Encontre os 4 problemas.', image: img, time: 120,
    zones: JSON.parse(fs.readFileSync(path.join(__dirname, 'diapositivo-campanha-zonas.json'), 'utf8')),
    explain: '1) O título não diz a ideia (por exemplo: «10 % nos pneus de inverno, até 31/03») · 2) Um parágrafo de 60 palavras, em letra pequena · 3) Título vermelho sobre azul, sem contraste · 4) Dois tipos de letra, e a explicação devia ir para as notas do orador' },
  // mito ou facto (1/2 e 2/2)
  mf('«Quanto mais texto tiver o diapositivo, menos coisas me esqueço de dizer.»', 0, 'É mito: o texto do orador vai para as notas.'),
  mf('«Posso usar qualquer imagem que encontro no Google Imagens, desde que não a venda.»', 0, 'É mito: as imagens têm dono.'),

  // ---------- Parte 2: construir no Google Slides ----------
  // quiz: logótipo em todos os diapositivos
  mc('Quer pôr o logótipo da empresa no canto de todos os 20 diapositivos. Qual é a forma certa?',
    ['Copiar e colar o logótipo 20 vezes', 'Pô-lo uma vez no editor de temas (Slide › Editar tema)', 'Pô-lo só no primeiro diapositivo', 'Pedir à IA que o desenhe'], 1,
    'No editor de temas (Slide › Editar tema): põe-se uma vez e aparece em todos os diapositivos.'),
  // jogo antes da Atividade 1 · opção A: palavras cruzadas por equipas (cerca de 8 min)
  { type: 'cross', text: 'Palavras cruzadas por equipas: à vez, cada equipa escolhe uma pista e responde no chat em 20 s (errada: a outra pode roubar o ponto)', time: 480,
    entries: [
      ['TÍTULO', 'Deve dizer a ideia do diapositivo, e não só o tema'],
      ['IDEIA', 'Lendo só os títulos, percebe-se a … da apresentação'],
      ['TEMA', 'Slide › Alterar … (muda o aspeto de tudo de uma vez)'],
      ['LOGÓTIPO', 'Põe-se uma vez em Slide › Editar tema e aparece em todos'],
      ['ORADOR', 'As notas do … ficam por baixo do diapositivo'],
      ['LINHAS', 'No máximo cinco … curtas por diapositivo'],
      ['IMAGEM', 'Inserir › …'],
      ['ALTERNATIVO', 'Texto … : descreve a imagem para um leitor de ecrã'],
      ['DIREITOS', 'Uma imagem do Google Imagens pode ter … de autor'],
      ['GRELHA', 'Ver › Vista de … (todos os diapositivos de uma vez)'],
      ['GRÁFICO', 'Inserir › … › A partir do Sheets'],
      ['ATUALIZAR', 'O botão que traz os números novos da folha para o diapositivo'],
      ['MOVIMENTO', 'O painel onde se escolhem transições e animações'],
      ['PÚBLICO', 'Antes de começar, pergunte: quem é o …?'],
    ].map(([word, clue]) => ({ word, clue })) },
  // jogo antes da Atividade 1 · opção B: letras baralhadas, como está na apresentação (CONTRASTE de reserva)
  letras('Esquema', 'Letras baralhadas · Slide › Aplicar …: a disposição do título e das caixas no diapositivo'),
  letras('Notas', 'Letras baralhadas · As … do orador ficam por baixo do diapositivo'),
  letras('Transição', 'Letras baralhadas · O efeito na passagem de um diapositivo para o seguinte'),
  letras('Contraste', 'Letras baralhadas (reserva) · O que falta a um título vermelho sobre fundo azul'),

  // ---------- Parte 3: apresentar e partilhar ----------
  mc('Vai apresentar numa reunião no Zoom e tem o email aberto com dados de clientes. O que partilha?',
    ['O ecrã inteiro, é mais rápido', 'Só a janela da apresentação', 'A vista de apresentador, com as notas', 'O ecrã inteiro, mas minimiza o email'], 1,
    'Só a janela da apresentação: o email e os dados dos clientes nunca aparecem.'),

  // ---------- Parte 4: apresentações e IA ----------
  mf('«Uma imagem gerada por IA pode ser usada sem cuidados, porque não tem dono.»', 0, 'É mito: pode ter erros ou marcas parecidas com marcas reais.'),
  mf('«Se a IA escreveu as notas do orador, não preciso de ensaiar.»', 0, 'É mito: ensaie na mesma, para dizer as ideias por palavras suas e acertar o tempo.'),
  mc('O chatbot escreveu «desconto de 15 %» num diapositivo, mas a ficha diz 10 %. O que faz?',
    ['Deixa, a IA deve saber', 'Corrige para 10 % e revê os outros números', 'Apaga o diapositivo todo', 'Pede outra apresentação até acertar'], 1,
    'Corrige para 10 % e revê os outros números: quem manda é a ficha, não a IA.'),
  // jogo antes da Atividade 2: adivinhar a palavra com cores (cerca de 6 min)
  ...[
    ['VISTA', '… de apresentador: o público não vê as notas'],
    ['TEMPO', 'O relógio da vista de apresentador mostra o … que passou'],
    ['SETAS', 'As teclas para avançar e recuar os diapositivos'],
    ['FICHA', 'Só entram na apresentação os dados da …'],
    ['DATAS', 'Confirme sempre as … que a IA escreveu'],
    ['ERROS', 'Imagens geradas por IA podem ter letreiros com …'],
    ['MARCA', 'Uma imagem de IA não pode mostrar uma … real'],
    ['FONTE', 'Indique a … de uma imagem que não é sua'],
    ['EMAIL', 'Feche-o antes de partilhar o ecrã no Zoom'],
    ['SLIDE', 'O menu do Google Slides onde estão o tema e os esquemas'],
  ].map(([w, h], k) => adivinha(w, h, k + 1)),

  // ---------- Fecho ----------
  mc('Qual destes títulos é melhor para um diapositivo?',
    ['Campanha', '10 % nos pneus de inverno, de 15/02 a 31/03', 'Diapositivo 2', 'Informações importantes'], 1,
    'O título diz a ideia: o quê, quanto e até quando.'),
  mc('Vai enviar a apresentação a um fornecedor, que não a deve alterar. Como envia?',
    ['Com o link de editor', 'Em PDF', 'Em .pptx, para ele poder corrigir', 'Por captura de ecrã de cada diapositivo'], 1,
    'Em PDF: o fornecedor vê tudo, mas não consegue alterar.'),
];
fs.writeFileSync(path.join(__dirname, 'sessao-11.json'), JSON.stringify({ title: 'Sessão 11 · Apresentações de diapositivos', questions }, null, 2));
console.log('ok', questions.length);
