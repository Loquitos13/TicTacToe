// Sessão 12 · Arquivo e gestão de documentos: perguntas, votação e jogos pela ordem da apresentação.
// node exemplos/sessao-12.js  → cria exemplos/sessao-12.json (um só questionário, pronto a importar)
const fs = require('fs'), path = require('path');
const poll = (text, options, time = 60) => ({ type: 'mc', poll: true, text, options, correct: [], time });
const mc = (text, options, c, explain, time = 60) => ({ type: 'mc', text, options, correct: [c], time, ...(explain ? { explain } : {}) });
const mf = (text, c, explain) => mc('Mito ou facto? ' + text, ['Mito', 'Facto'], c, explain, 30);
// adivinhar a palavra com cores: a dica fica escondida e só aparece se não acertarem ao fim de 3 tentativas
const cores = (answer, hint, label) => ({ type: 'guess', text: `${label}: adivinhe a palavra de ${[...answer.normalize('NFD').replace(/\p{M}/gu, '')].length} letras`, answer, maxTries: 6, hint, hintAfter: 3, time: 120 });
const forca = (answer, hint, k, n) => ({ type: 'hangman', text: `Forca (${k} de ${n}): ${hint}`, answer, maxWrong: 6, time: 90 });
// completar espaços: [[palavra]] em cada espaço; as palavras extra baralham o banco de palavras
const completar = (text, extra) => ({ type: 'fill', text, options: extra, time: 90 });

// ---------- perguntas da apresentação (também vão para a batata quente) ----------
// as opções erradas e as da votação são minhas: a lista da sessão só trazia a resposta certa
const Q9 = ['A proposta à Frota Ribeira já foi aceite e o contrato está assinado. Em que fase fica a proposta?',
  ['Corrente', 'Intermédio', 'Definitivo', 'Já pode ser eliminada'], 1,
  'Intermédio: o assunto terminou (a proposta foi aceite e o contrato assinado), mas a proposta ainda pode ser pedida.'];
const M12 = ['Uma pasta «Diversos» é prática, desde que se arrume de vez em quando.', 0,
  'É mito: «Diversos» não é uma classe. Cada documento vai para a sua classe do plano de classificação.'];
const M13 = ['Quando um documento já não serve, qualquer pessoa o pode apagar.', 0,
  'É mito: só se elimina no fim do prazo da tabela, com autorização e registo.'];
const Q17 = ['Qual destes nomes segue as regras para a ata de 3/02/2027?',
  ['Ata reunião equipa 3-2-2027.docx', '03-02-2027_Ata_Reuniao_Equipa.docx', '2027-02-03_Ata_Reuniao_Equipa.docx', '2027-02-03 Ata Reunião Equipa.docx'], 2,
  'A data vai no início, no formato AAAA-MM-DD, e não há espaços nem acentos: usa-se o hífen ou o traço de sublinhado.'];
const Q33 = ['A PneuSul enviou a fatura corrigida e os colegas já têm a ligação da antiga. O que faz?',
  ['Envia aos colegas uma ligação nova', 'Gerir versões › Carregar nova versão', 'Carrega-a com o nome «fatura (1)»', 'Apaga a antiga e carrega a nova'], 1,
  'Com Gerir versões › Carregar nova versão, o ficheiro continua a ser o mesmo: a ligação que os colegas têm passa a abrir a fatura corrigida.'];
const M38 = ['Se a IA leu o documento, a data que propõe no nome está sempre certa.', 0,
  'É mito: confira sempre a data no documento. Quando lhe falta a data, a IA pode inventar uma.'];
const M39 = ['Posso colar a lista de clientes no chatbot para a classificar mais depressa.', 0,
  'É mito: os dados pessoais dos clientes não se colam num chatbot.'];
const Q40 = ['A IA propôs o código 07.02 e o plano vai de 01 a 06. O que faz?',
  ['Aceita o 07.02 que a IA propôs', 'Usa 05.03 e confere as outras', 'Acrescenta a classe 07 ao plano', 'Deixa o documento sem código'], 1,
  'O código 07.02 não existe, porque o plano vai de 01 a 06: a IA inventou-o. Usa-se o código certo do plano (05.03) e conferem-se as outras propostas.'];
const Q43 = ['Porque é que a data no nome se escreve AAAA-MM-DD?',
  ['Porque é o formato usado em Portugal', 'Para a ordem alfabética ser a ordem cronológica', 'Porque o Google Drive só aceita esse formato', 'Para o nome ficar mais curto'], 1,
  'Com o ano primeiro, os ficheiros ordenados pelo nome ficam também ordenados pela data.'];
const Q44 = ['Um mecânico saiu e ainda tem acesso à pasta «01 Clientes». O que se faz?',
  ['Nada, desde que ele não abra a pasta', 'Retira-se o acesso na revisão de acessos', 'Muda-se o nome da pasta', 'Apaga-se a pasta e cria-se outra'], 1,
  'Uma vez por mês revêem-se os acessos e retira-se o acesso a quem saiu da empresa.'];

// ---------- jogos de revisão (diapositivo 41) ----------
const FORCA = [
  ['Arquivo', 'Conjunto de documentos guardados com regras'],
  ['Corrente', 'A fase do arquivo com o que se usa todos os dias'],
  ['Intermédio', 'A fase do que terminou, mas ainda pode ser pedido'],
  ['Definitivo', 'A fase do que se guarda para sempre (também chamado histórico)'],
  ['Classificação', 'O plano que arruma os documentos em classes e séries'],
  ['Classe', 'Cada documento deve ter uma; a pasta «Diversos» não é uma'],
  ['Eliminar', 'Só no fim do prazo da tabela, com autorização e registo'],
  ['Conservação', 'Etapa do ciclo de vida: o assunto terminou, mas o documento fica'],
  ['Atalho', 'Põe um ficheiro em duas pastas sem o copiar'],
  ['Duplicado', '«fatura» e «fatura (1)» parecem um…'],
  ['Versão', 'Indica-se com V e dois algarismos'],
  ['Hífen', 'Usa-se no lugar dos espaços'],
  ['Organizar', 'Botão direito › ________ › Mover'],
  ['Sublinhado', 'O traço que também substitui os espaços'],
  ['Auditoria', 'Registo de quem fez o quê, e quando'],
  ['Proprietário', 'No separador Detalhes: o dono do ficheiro'],
  ['Descrição', 'Detalhes › Adicionar …'],
  ['Atividade', 'Separador que mostra quem mudou o nome e moveu'],
  ['Restrito', 'O acesso geral certo para o arquivo'],
  ['Permissões', 'Leitor, Comentador ou Editor'],
  ['Comentador', 'O papel de quem vê e deixa comentários, mas não altera'],
  ['Registo', 'Dar entrada formal a um documento no sistema'],
  ['Inventar', 'O que a IA faz quando lhe falta uma data, se não lhe disserem que não'],
  ['Gemini', 'A IA que testámos dentro do Google Drive'],
];
// PRAZO, PASTA e SÉRIE já saem no jogo do diapositivo 21, por isso não se repetem aqui
const SECRETA = [
  ['Plano', 'O de classificação arruma os documentos'],
  ['Ciclo', 'O … de vida do documento'],
  ['Fases', 'Corrente, intermédio e definitivo são as três …'],
  ['Mover', 'Organizar › …'],
  ['Datas', 'Vão no início do nome, com o ano primeiro'],
  ['Nomes', 'Os dos ficheiros começam pela data'],
  ['Drive', 'O serviço da Google que usámos como arquivo'],
  ['Local', 'No separador Detalhes: a pasta onde o ficheiro está'],
  ['Gerir', 'Informações do ficheiro › … versões'],
  ['Fonte', 'Um dos filtros da pesquisa do Drive, ao lado de Modificado'],
  ['Papel', 'Leitor, Comentador ou Editor: cada pessoa tem o seu …'],
  ['Dados', 'Os pessoais não se colam num chatbot'],
];
// os espaços (as palavras a negrito não chegaram como negrito na mensagem: são as palavras-chave de cada parágrafo)
const ESPACOS = [
  ['O ciclo de vida e as fases: Um documento é criado ou recebido, é utilizado, é [[conservado]] e chega ao destino final. O arquivo [[corrente]] tem o que se usa todos os dias; o [[intermédio]] guarda o que terminou mas ainda pode ser pedido; o [[definitivo]], também chamado [[histórico]], guarda o que tem valor para sempre.',
    ['eliminado', 'temporário', 'antigo']],
  ['O plano e os códigos: O plano de [[classificação]] arruma os documentos pelas [[funções]] da empresa, e não pelas pessoas. Cada classe divide-se em [[séries]], e cada uma recebe um código. Usa-se sempre o mesmo número de [[algarismos]] e nunca se reutiliza um código antigo. Quanto tempo se guarda cada documento diz a tabela de [[prazos]].',
    ['pastas', 'letras', 'datas']],
  ['As regras dos nomes: A data vai no [[início]] do nome, no formato [[AAAA-MM-DD]], para a ordem alfabética ser a ordem [[cronológica]]. Não se usam espaços nem [[acentos]]: usa-se o [[hífen]] ou o traço de sublinhado. A versão indica-se com V e dois algarismos, e a versão fechada leva a palavra [[Final]].',
    ['fim', 'DD-MM-AAAA', 'ponto', 'Nova']],
  ['No Google Drive: Para criar uma pasta, carrega-se em [[Novo]] › Nova pasta. Para dar um nome útil, botão direito › [[Mudar o nome]]. Para levar o ficheiro para a pasta certa, Organizar › [[Mover]]. Para o ficheiro aparecer em duas pastas sem o copiar, Organizar › Adicionar [[atalho]]. O que se apaga fica no [[lixo]] durante 30 dias.',
    ['Copiar', 'cópia', 'Partilhar', 'arquivo']],
  ['O Drive como sistema de arquivo: O botão Ver detalhes mostra o tipo, o tamanho, o local e o [[proprietário]]. O separador [[Atividade]] mostra quem mudou o nome e quem moveu o ficheiro, e funciona como registo de [[auditoria]]. Para manter o mesmo ficheiro com a fatura corrigida, usa-se [[Gerir versões]]. Por baixo da pesquisa há os filtros Tipo, Pessoas, Modificado e [[Fonte]].',
    ['editor', 'Comentários', 'Fazer uma cópia', 'Tamanho']],
  ['Partilhar com cuidado: Na janela Partilhar, cada pessoa tem um papel: Leitor, [[Comentador]] ou Editor. O acesso geral do arquivo deve ser [[Restrito]]. Com «Qualquer pessoa com o [[link]]», quem receber a ligação também abre. Uma vez por [[mês]] revêem-se os [[acessos]] e retira-se o acesso a quem saiu da empresa.',
    ['Proprietário', 'Público', 'ano', 'email']],
];
// batata quente: os quizzes e os mito ou facto da apresentação (diapositivos 9, 12, 13, 17, 33, 38, 39, 40, 43 e 44)
const potQ = ([q, options, c, a]) => ({ q, options, correct: c, a });
const potM = ([q, c, a]) => ({ q: 'Mito ou facto? ' + q, options: ['Mito', 'Facto'], correct: c, a });

const questions = [
  // ---------- antes do intervalo ----------
  // 19:04 · diapositivo 4 · votação (não há resposta certa)
  poll('Quando precisa de um ficheiro antigo, como costuma encontrá-lo?',
    ['Pesquiso pelo nome do ficheiro', 'Abro as pastas, uma a uma', 'Procuro nos emails, nos anexos', 'Peço a um colega que mo envie', 'Muitas vezes não o encontro']),
  // 19:19 · diapositivo 9 · quiz
  mc(...Q9),
  // 19:27 e 19:29 · diapositivos 12 e 13 · mito ou facto
  mf(...M12),
  mf(...M13),
  // 19:40 · diapositivo 17 · quiz
  mc(...Q17),
  // 19:55 · diapositivo 21 · jogo «A palavra com cores» (ATALHO de reserva)
  cores('PRAZO', 'Só se elimina um documento no fim do … da tabela', 'A palavra com cores (1 de 3)'),
  cores('PASTA', 'Novo › Nova …', 'A palavra com cores (2 de 3)'),
  cores('SÉRIE', 'Cada classe do plano divide-se em várias, cada uma com o seu código', 'A palavra com cores (3 de 3)'),
  cores('ATALHO', 'Põe um ficheiro em duas pastas sem o copiar', 'A palavra com cores (reserva)'),

  // ---------- depois do intervalo ----------
  // 21:21 · diapositivo 33 · quiz
  mc(...Q33),
  // 21:36 e 21:38 · diapositivos 38 e 39 · mito ou facto
  mf(...M38),
  mf(...M39),
  // 21:39 · diapositivo 40 · quiz
  mc(...Q40),
  // 21:42 · diapositivo 41 · jogos de revisão
  // adivinhar a palavra (forca), 12 min: o formador escolhe quantas rondas faz
  ...FORCA.map(([w, h], k) => forca(w, h, k + 1, FORCA.length)),
  // palavra secreta (5 letras), 10 min
  ...SECRETA.map(([w, h], k) => cores(w.toUpperCase(), h, `Palavra secreta (${k + 1} de ${SECRETA.length})`)),
  // batata quente, 8 min: a pergunta segue com a batata (escolha múltipla; as opções aparecem baralhadas)
  { type: 'potato', text: '🥔 Batata quente: respondam à pergunta e passem a batata!', time: 30, fuseMin: 20, fuseMax: 40, pts: 100, penalty: 50,
    rounds: [{ theme: 'Sessão 12 · revisão', questions: [potQ(Q9), potM(M12), potM(M13), potQ(Q17), potQ(Q33), potM(M38), potM(M39), potQ(Q40), potQ(Q43), potQ(Q44)] }] },
  // completar espaços, 7 min
  ...ESPACOS.map(([t, extra]) => completar(t, extra)),
  // 22:22 e 22:24 · diapositivos 43 e 44 · quiz final
  mc(...Q43),
  mc(...Q44),
];

// confere com a lista da sessão: B · Mito · Mito · C · B · Mito · Mito · B · B · B
const key = questions.filter(q => q.type === 'mc' && !q.poll).map(q => q.options.length === 2 ? q.options[q.correct[0]] : 'ABCD'[q.correct[0]]).join(' ');
if (key !== 'B Mito Mito C B Mito Mito B B B') throw new Error('respostas trocadas: ' + key);
for (const q of questions) {
  if ((q.explain || '').length > 400) throw new Error('explicação comprida: ' + q.text);
  if (q.type === 'hangman' && !/^[\p{L} ]{2,30}$/u.test(q.answer)) throw new Error('forca: ' + q.answer);
}
fs.writeFileSync(path.join(__dirname, 'sessao-12.json'), JSON.stringify({ title: 'Sessão 12 · Arquivo e gestão de documentos', questions }, null, 2));
const n = t => questions.filter(q => q.type === t).length;
console.log('ok', questions.length, '· escolha múltipla', n('mc'), '· adivinha', n('guess'), '· forca', n('hangman'), '· batata', n('potato'), '· completar', n('fill'));
