// Sessão 10 (continuação de folha de cálculo e proteção): perguntas, votações e jogos pela ordem da apresentação.
// node exemplos/sessao-10.js  → cria exemplos/sessao-10.json (um só questionário, pronto a importar)
const fs = require('fs'), path = require('path');
const poll = (text, options, time = 60) => ({ type: 'mc', poll: true, text, options, correct: [], time });
const mc = (text, options, c, explain, time = 60) => ({ type: 'mc', text, options, correct: [c], time, ...(explain ? { explain } : {}) });
const mf = (text, c, explain) => mc('Mito ou facto? ' + text, ['Mito', 'Facto'], c, explain, 30);
const forca = (answer, hint) => ({ type: 'hangman', text: hint, answer, maxWrong: 6, time: 90 });

const questions = [
  // ---------- antes do intervalo ----------
  // 19:04 · diapositivo 4 · diagnóstico (2 min)
  poll('Já lhe aconteceu perder trabalho, ou ver uma folha estragada por outra pessoa?',
    ['Sim, apagaram-me fórmulas ou dados', 'Sim, perdi um ficheiro que não estava guardado', 'Sim, enviei um ficheiro com dados que não devia', 'Nunca me aconteceu']),
  // 19:16 · diapositivo 8 · quiz «Que coluna devolve?» (3 min)
  mc('A tabela de preços está em D2:G20, com o código, o artigo, a categoria e o preço. Que número de coluna dá o preço no PROCV?',
    ['7', '4', '3', 'Não dá'], 1, '4: conta-se a partir da 1.ª coluna da tabela (D é a 1.ª, G é a 4.ª).'),
  // 19:41 · diapositivo 17 · quiz «Que gráfico para esta pergunta?» (3 min)
  mc('Que gráfico para esta pergunta? O diretor quer ver como evoluíram as vendas de pneus de janeiro a dezembro.',
    ['Circular com 12 fatias', 'Linhas', 'Uma tabela com os 12 números', 'Colunas empilhadas'], 1, 'Linhas: mostram a evolução ao longo do tempo, mês a mês.'),
  // 19:47 · diapositivos 20 e 21 · mito ou facto sobre versões (3 min)
  mf('Se restaurar uma versão antiga, as alterações feitas depois perdem-se para sempre.', 0,
    'É mito: as versões mais recentes continuam no histórico de versões e pode voltar a elas.'),
  mf('Fazer «Guardar como» um ficheiro novo todos os dias é a melhor forma de guardar versões no Google Sheets.', 0,
    'É mito: o Google Sheets guarda as versões sozinho. Basta dar um nome à versão em Ficheiro › Histórico de versões.'),
  // 19:56 · diapositivo 23 · jogo «Adivinhar a palavra» (4 min, forca com 6 erros)
  forca('Histórico', 'Em Ficheiro, é onde se encontram e restauram as versões anteriores'),
  forca('Circular', 'O gráfico para as partes de um todo, com poucas fatias'),
  forca('Falso', 'A última parte do PROCV, que pede uma correspondência exata'),
  forca('Legenda', 'De reserva · Diz o que representa cada cor do gráfico'),

  // ---------- depois do intervalo ----------
  // 21:12 · diapositivo 31 · quiz «Aviso ou restrição?» (3 min)
  mc('Quatro colegas preenchem a folha de inscrições. A coluna Preço tem fórmulas que só a Sofia deve mudar. O que faz?',
    ['Oculta a coluna', 'Restringe quem pode editar F2:F13, só a Sofia', 'Mostra um aviso em toda a folha', 'Pinta a coluna de vermelho'], 1,
    'Restringir quem pode editar F2:F13: o aviso só pergunta se tem a certeza, e ocultar ou pintar não impedem ninguém de mudar.'),
  // 21:19 · diapositivos 34 e 35 · mito ou facto sobre proteger (3 min)
  mf('Ocultar a coluna dos telemóveis protege os dados dos clientes quando partilho o ficheiro.', 0,
    'É mito: quem recebe o ficheiro pode voltar a mostrar a coluna; os dados continuam lá.'),
  mf('No Excel, as células já estão «Bloqueadas», mas isso só funciona depois de proteger a folha.', 1,
    'É facto: todas as células vêm com «Bloqueada» ligado, mas só ficam protegidas depois de Rever › Proteger Folha.'),
  // 21:40 · diapositivo 41 · quiz «O que vai para o chatbot?» (3 min)
  mc('Quer pedir a um chatbot o total de marcações por serviço. O que cola?',
    ['A folha inteira', 'Uma cópia só com o serviço, a data e o preço', 'Os nomes, mas sem os telemóveis', 'Uma captura de ecrã da folha inteira'], 1,
    'Uma cópia só com o serviço, a data e o preço: chega para o total e não leva nomes nem telemóveis dos clientes.'),
  // 21:43 · diapositivo 42 · jogo «Batata quente» por equipas (8 min): as perguntas seguem a batata
  { type: 'potato', text: '🥔 Batata quente por equipas', time: 30, fuseMin: 30, fuseMax: 50, pts: 100, penalty: 50,
    rounds: [{ theme: 'Sessão 10 · revisão', questions: [
      { q: 'A tabela vai de B2 a E20 e o preço está na coluna E. Que número de coluna se escreve?', keys: ['4', 'quatro', 'coluna 4', '4ª', '4.ª', 'quarta'], a: '4' },
      { q: 'Que função troca o #N/A por uma mensagem clara?', keys: ['SE.ERRO', '=SE.ERRO', 'se erro', 'seerro', 'iferror'], a: 'SE.ERRO' },
      { q: 'Que gráfico mostra melhor a evolução das vendas ao longo de 12 meses?', keys: ['linhas'], a: 'Linhas.' },
      { q: 'Onde se dá um nome à versão atual?', keys: ['histórico versões', 'nome versão', 'nomear versão'], a: 'Ficheiro › Histórico de versões › Atribuir um nome à versão atual.' },
      { q: 'Qual é a diferença entre mostrar um aviso e restringir quem pode editar?', keys: ['impede', 'impedem', 'impedir', 'bloqueia', 'bloquear', 'não deixa', 'proíbe', 'só avisa', 'só pergunta', 'não pode editar'], a: 'O aviso só pergunta se a pessoa tem a certeza; a restrição impede mesmo.' },
      { q: 'Que ferramenta faz uma coluna só aceitar Marcado, Feito ou Cancelado?', keys: ['validação', 'menu pendente', 'lista pendente', 'pendente', 'lista suspensa', 'dropdown'], a: 'Dados › Validação de dados, com um menu pendente.' },
      { q: 'Desempate · Ocultar uma coluna protege os dados?', keys: ['não'], a: 'Não.' },
    ] }] },
  // 22:23 · diapositivos 46 e 47 · quiz final (4 min)
  mc('O PROCV devolve o preço de outro artigo, sem dar erro. Qual é a causa mais provável?',
    ['O código não existe', 'Falta o FALSO no fim', 'A célula está formatada como moeda', 'O ficheiro não foi guardado'], 1,
    'Sem o FALSO no fim, o PROCV procura um valor aproximado e pode devolver o preço de outro artigo, sem dar erro.'),
  mc('Alguém apagou ontem metade da tabela. Qual é o caminho mais rápido para a recuperar?',
    ['Ctrl+Z várias vezes', 'Ficheiro › Histórico de versões › restaurar a versão de ontem', 'Pedir ao chatbot que reconstrua a tabela', 'Não há forma de recuperar'], 1,
    'Ficheiro › Histórico de versões: abre a versão de ontem e restaura-a.'),
];
fs.writeFileSync(path.join(__dirname, 'sessao-10.json'), JSON.stringify({ title: 'Sessão 10 · Continuação de folha de cálculo e proteção', questions }, null, 2));
console.log('ok', questions.length);
