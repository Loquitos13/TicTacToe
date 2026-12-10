// Sessão 13 · Cópias de segurança, nuvem e dados pessoais: perguntas, votação e jogos pela ordem da apresentação.
// node exemplos/sessao-13.js  → cria exemplos/sessao-13.json (um só questionário, pronto a importar)
const fs = require('fs'), path = require('path');
const { buildCrossword } = require('../public/crossword');
const poll = (text, options, time = 60) => ({ type: 'mc', poll: true, text, options, correct: [], time });
const mc = (text, options, c, explain, time = 60) => ({ type: 'mc', text, options, correct: [c], time, ...(explain ? { explain } : {}) });
const mf = (text, c, explain) => mc('Mito ou facto? ' + text, ['Mito', 'Facto'], c, explain, 30);
// palavra secreta (cores por letra): a dica fica escondida e só aparece se não acertarem ao fim de 3 tentativas
const cores = (answer, hint, label) => ({ type: 'guess', text: `${label}: adivinhe a palavra de ${[...answer.normalize('NFD').replace(/\p{M}/gu, '')].length} letras`, answer, maxTries: 6, hint, hintAfter: 3, time: 120 });
const forca = (answer, hint, k, n) => ({ type: 'hangman', text: `Forca (${k} de ${n}): ${hint}`, answer, maxWrong: 6, time: 90 });
// completar espaços: [[palavra]] em cada espaço; as palavras extra baralham o banco de palavras
const completar = (text, extra) => ({ type: 'fill', text, options: extra, time: 90 });

// ---------- perguntas da apresentação (também vão para a batata quente) ----------
// a lista da sessão só trazia a resposta certa: as outras opções, as da votação, as explicações,
// as pistas dos jogos e os textos para completar são meus
const Q10 = ['O único ficheiro do orçamento está numa pen, no bolso do diretor. O que está mal?',
  ['Nada: a pen anda sempre com o diretor', 'A pen é a única cópia: perde-se ou estraga-se facilmente', 'O orçamento devia estar em PDF', 'A pen devia ter mais espaço'], 1,
  'Uma só cópia, num objeto pequeno que anda no bolso, perde-se, estraga-se ou é roubada. Um ficheiro importante precisa de mais cópias, noutros sítios (regra 3-2-1).'];
const M11 = ['Se os meus ficheiros estão na nuvem, já tenho uma cópia de segurança.', 0,
  'É mito: a nuvem sincroniza. Se um ficheiro for apagado ou estragado no computador, o mesmo acontece na nuvem. A cópia de segurança é uma cópia à parte.'];
const Q19 = ['A cópia está num disco sempre ligado e um programa malicioso cifra os ficheiros. O que acontece?',
  ['O disco externo protege-se sozinho', 'As cópias no disco também ficam cifradas', 'Só os ficheiros do computador ficam cifrados', 'O antivírus devolve os ficheiros'], 1,
  'Um disco sempre ligado é cifrado ao mesmo tempo que o computador. Por isso, o disco da cópia só se liga para copiar e depois desliga-se.'];
const Q30 = ['O «suporte da Google» pede o código que chegou ao seu telemóvel. O que faz?',
  ['Dá o código, porque é da Google', 'Não dá o código e desliga', 'Dá só metade do código', 'Pede-lhe que ligue mais tarde'], 1,
  'O código serve para entrar na sua conta, e ninguém da Google o pede. Quem pede o código quer entrar na conta: não o dê a ninguém e desligue.'];
const M31 = ['Se formatar a pen, os ficheiros antigos ficam irrecuperáveis.', 0,
  'É mito: a formatação rápida só marca o espaço como livre, e com um programa de recuperação muitos ficheiros voltam. Antes de dar ou deitar fora a pen, faça a formatação completa (sem «Formatação rápida»).'];
const Q37 = ['Um colega quer colar a lista de clientes no chatbot para escrever SMS. O que lhe diz?',
  ['Sim, desde que apague a conversa no fim', 'Não: peça a mensagem sem a lista e personalize na folha de cálculo', 'Sim, se tirar as moradas', 'Sim, porque o chatbot não guarda nada'], 1,
  'Os dados dos clientes não se colam num chatbot. Peça só o texto da mensagem, sem dados, e junte o nome de cada cliente na folha de cálculo.'];
const M38 = ['A matrícula de um carro não é um dado pessoal.', 0,
  'É mito: a matrícula permite chegar ao dono do carro, por isso é um dado pessoal.'];
const M39 = ['Se apagar a conversa no chatbot, os dados deixam de existir em todo o lado.', 0,
  'É mito: a empresa do chatbot pode guardar cópias durante algum tempo e, conforme as definições, usar a conversa para treinar o modelo. O mais seguro é não colar dados pessoais.'];
const Q43 = ['Qual destas situações cumpre a regra 3-2-1?',
  ['O original no computador e uma cópia numa pen', 'Drive + disco externo desligado + segundo disco noutra casa', 'Três cópias no mesmo disco externo', 'O computador sincronizado com o Drive'], 1,
  '3 cópias (o Drive e dois discos), em 2 tipos de suporte (nuvem e disco), e pelo menos 1 fora de casa (o Drive e o disco na outra casa). O disco desligado fica a salvo dos vírus.'];
const Q44 = ['Para enviar o SMS da campanha, que dados do cliente são precisos?',
  ['Nome, telemóvel e se aceitou receber', 'Nome, telemóvel, morada e data de nascimento', 'A ficha inteira do cliente', 'Telemóvel, NIF e matrícula do carro'], 0,
  'Só se usam os dados precisos para a finalidade (minimização): para o SMS bastam o nome, o telemóvel e a autorização para receber campanhas.'];

// ---------- jogo do diapositivo 21 ----------
const CRUZADAS = [
  ['NUVEM', 'Guarda os ficheiros em servidores, na internet'],
  ['DISCO', 'O externo guarda a cópia e, depois de copiar, fica desligado'],
  ['PEN', 'Pequena, anda no bolso e perde-se com facilidade'],
  ['LIXO', 'No Google Drive, o que se apaga fica aqui durante 30 dias'],
  ['RESTAURAR', 'Trazer os ficheiros de volta a partir da cópia'],
  ['SINCRONIZAR', 'Manter iguais o computador e a nuvem (não é uma cópia de segurança)'],
  ['TAKEOUT', 'Google …: descarregar uma cópia de todos os dados da conta'],
  ['VERSÕES', 'O histórico de … deixa voltar a um ficheiro como estava antes'],
];

// ---------- jogos de revisão (diapositivo 41) ----------
const FORCA = [
  ['Suporte', 'O falso «… da Google» que pede o código do SMS'],
  ['Nuvem', 'Guarda os ficheiros em servidores, na internet'],
  ['Armazenamento', 'O espaço da conta: a Google dá 15 GB de … grátis'],
  ['Mensalidade', 'O que se paga todos os meses por mais espaço na nuvem'],
  ['Servidor', 'O computador, num centro de dados, onde a nuvem guarda os ficheiros'],
  ['Cartão', 'O … de memória do telemóvel ou da máquina fotográfica'],
  ['Sincronizar', 'Manter iguais o computador e a nuvem (não é uma cópia de segurança)'],
  ['Restaurar', 'Trazer os ficheiros de volta a partir da cópia'],
  ['Reciclagem', 'No Windows, o que se apaga vai primeiro para a …'],
  ['Takeout', 'Google …: descarregar uma cópia de todos os dados da conta'],
  ['Desligada', 'Uma das cópias deve ficar …, a salvo dos vírus'],
  ['Histórico', 'O … de versões deixa voltar a uma versão anterior'],
  ['Validação', 'A … em dois passos pede um código além da palavra-passe'],
  ['Palavra-passe', 'Deve ser longa e diferente em cada conta'],
  ['Gestor', 'O … de palavras-passe guarda-as todas em segurança'],
  ['Formatar', 'Apagar tudo da pen (a versão rápida não apaga de vez)'],
  ['Código', 'Chega por SMS e não se dá a ninguém'],
  ['Apagamento', 'O direito ao …: pedir à empresa que apague os seus dados'],
  ['Minimização', 'Recolher só os dados precisos'],
  ['Pseudonimizar', 'Trocar os nomes por códigos antes de usar os dados'],
  ['Finalidade', 'Os dados só se usam para a … para que foram recolhidos'],
  ['Matrícula', 'A do carro também é um dado pessoal'],
  ['Privacidade', 'As definições de … dizem quem vê e usa os seus dados'],
  ['Chatbot', 'Programa que conversa e escreve textos, como o ChatGPT ou o Gemini'],
];
const SECRETA = [
  ['Disco', 'O … externo da cópia fica desligado'],
  ['Fotos', 'O que se perdia se o telemóvel avariasse hoje sem cópia'],
  ['Custo', 'A mensalidade da nuvem é um … pequeno, comparado com perder tudo'],
  ['Local', 'Na regra 3-2-1, uma cópia fica noutro …, fora de casa'],
  ['Cópia', 'A de segurança faz-se à parte e testa-se'],
  ['Lixos', 'O do Drive e o do Gmail são dois … que guardam o que se apaga 30 dias'],
  ['Teste', 'Restaurar um ficheiro da cópia, de vez em quando, é fazer um …'],
  ['Volta', 'Restaurar é trazer os ficheiros de …'],
  ['Passe', 'Palavra-…: longa e diferente em cada conta'],
  ['Chave', 'As «… de acesso» entram na conta com o rosto ou a impressão digital'],
  ['Cifra', 'O programa malicioso … os ficheiros e pede um resgate'],
  ['Dados', 'Os pessoais não se colam num chatbot'],
  ['Nomes', 'Pseudonimizar é trocar os … por códigos'],
  ['Lista', 'A … de clientes não vai para o chatbot'],
];
const ESPACOS = [
  ['A regra 3-2-1: Faça [[três]] cópias dos ficheiros importantes, em [[dois]] tipos de suporte diferentes (por exemplo, a nuvem e um disco externo), com [[uma]] delas fora de casa ou da empresa. O disco da cópia fica [[desligado]] e só se liga para copiar, para não ser cifrado por um programa malicioso. De vez em quando, faça um [[teste]]: restaure um ficheiro da cópia e confirme que abre.',
    ['quatro', 'ligado', 'resumo']],
  ['Sincronizar não é copiar: O Google Drive e o OneDrive [[sincronizam]] o computador com a [[nuvem]]: o que se apaga num lado desaparece também no outro. O que se apaga vai para o [[lixo]], onde fica [[30]] dias. Para voltar a uma versão anterior, usa-se o [[histórico]] de versões. Para descarregar uma cópia de todos os dados da conta Google, usa-se o Google [[Takeout]].',
    ['copiam', 'pasta', '7', 'Fotos']],
  ['Proteger a conta: A palavra-passe deve ser [[longa]] e diferente em cada conta, e o [[gestor]] de palavras-passe guarda-as todas. A [[validação]] em dois passos pede, além da palavra-passe, um [[código]] que chega ao telemóvel. Esse código não se dá a [[ninguém]], nem ao «suporte da Google»: quem o pede quer [[entrar]] na sua conta.',
    ['curta', 'técnico', 'colega', 'sair']],
  ['Pens, cartões e formatação: Uma [[pen]] ou um [[cartão]] de memória perdem-se e estragam-se com facilidade, por isso nunca são a única cópia. A formatação [[rápida]] não apaga os ficheiros: com um programa de [[recuperação]], muitos voltam. Antes de dar ou deitar fora uma pen, faça a formatação [[completa]]. No Windows, o que se apaga vai primeiro para a [[Reciclagem]].',
    ['nuvem', 'lenta', 'parcial', 'Transferências']],
  ['Dados pessoais: É dado pessoal qualquer informação sobre uma pessoa que se possa [[identificar]]: o nome, o telemóvel, o email e até a [[matrícula]] do carro. Só se recolhem os dados precisos (é a [[minimização]]) e só se usam para a [[finalidade]] para que foram recolhidos. Trocar os nomes por códigos chama-se [[pseudonimizar]]. O cliente pode pedir o [[apagamento]] dos seus dados.',
    ['cor', 'maximização', 'publicidade', 'sincronizar']],
  ['Chatbots e dados: Os dados pessoais dos clientes não se [[colam]] num chatbot. Para escrever um SMS, peça só o [[texto]] da mensagem, sem a [[lista]], e personalize-o na folha de [[cálculo]]. Apagar a conversa não chega: a empresa do chatbot pode guardar [[cópias]] durante algum tempo. Veja nas definições de [[privacidade]] se as conversas servem para treinar o modelo.',
    ['enviam', 'morada', 'versões', 'impressão']],
];
// batata quente: os quizzes e os mito ou facto da noite (diapositivos 10, 11, 19, 30, 31, 37, 38, 39, 43 e 44)
const potQ = ([q, options, c, a]) => ({ q, options, correct: c, a });
const potM = ([q, c, a]) => ({ q: 'Mito ou facto? ' + q, options: ['Mito', 'Facto'], correct: c, a });

const questions = [
  // ---------- antes do intervalo ----------
  // 19:04 · diapositivo 4 · votação (não há resposta certa)
  poll('Se o seu telemóvel avariasse hoje, o que acontecia às suas fotografias?',
    ['Estão na nuvem: não perdia nenhuma', 'Tenho cópia no computador ou num disco', 'Perdia algumas', 'Perdia quase todas', 'Não sei']),
  // 19:22 · diapositivo 10 · quiz
  mc(...Q10),
  // 19:25 · diapositivo 11 · mito ou facto
  mf(...M11),
  // 19:45 · diapositivo 19 · quiz
  mc(...Q19),
  // 19:54 · diapositivo 21 · jogo «Palavras cruzadas» (5 min)
  { type: 'cross', text: 'Palavras cruzadas: preencham a grelha no telemóvel (cada palavra certa dá pontos)', time: 300,
    entries: CRUZADAS.map(([word, clue]) => ({ word, clue })) },
  // 20:00 · diapositivo 22 · Atividade 1: inventário e plano 3-2-1 (25 min) e correção: fora do quiz

  // ---------- depois do intervalo ----------
  // 21:15 · diapositivo 30 · quiz
  mc(...Q30),
  // 21:18 · diapositivo 31 · mito ou facto
  mf(...M31),
  // 21:32 · diapositivo 37 · quiz
  mc(...Q37),
  // 21:35 e 21:37 · diapositivos 38 e 39 · mito ou facto
  mf(...M38),
  mf(...M39),
  // 21:43 · diapositivo 41 · jogos de revisão (36 min): o formador escolhe quantas rondas faz de cada jogo
  // adivinhar a palavra (forca)
  ...FORCA.map(([w, h], k) => forca(w, h, k + 1, FORCA.length)),
  // palavra secreta (5 letras, cores por letra)
  ...SECRETA.map(([w, h], k) => cores(w.toUpperCase(), h, `Palavra secreta (${k + 1} de ${SECRETA.length})`)),
  // batata quente: a pergunta segue com a batata (escolha múltipla; as opções aparecem baralhadas)
  { type: 'potato', text: '🥔 Batata quente: respondam à pergunta e passem a batata!', time: 30, fuseMin: 20, fuseMax: 40, pts: 100, penalty: 50,
    rounds: [{ theme: 'Sessão 13 · revisão', questions: [potQ(Q10), potM(M11), potQ(Q19), potQ(Q30), potM(M31), potQ(Q37), potM(M38), potM(M39), potQ(Q43), potQ(Q44)] }] },
  // completar espaços
  ...ESPACOS.map(([t, extra]) => completar(t, extra)),
  // 22:22 e 22:24 · diapositivos 43 e 44 · quiz final
  mc(...Q43),
  mc(...Q44),
  // 22:28 · diapositivo 46 · opinião
  { type: 'scale', text: 'Como avalia a sessão de hoje?', scaleTo: 5, scaleMin: 'Pouco útil', scaleMax: 'Muito útil', time: 60, options: [], correct: [] },
  { type: 'cloud', text: 'O que vai fazer já esta semana? (ex.: cópia das fotos, validação em 2 passos)', words: 2, time: 90, options: [], correct: [] },
];

// confere com a lista da sessão: B · Mito · B · B · Mito · B · Mito · Mito · B · A
const key = questions.filter(q => q.type === 'mc' && !q.poll).map(q => q.options.length === 2 ? q.options[q.correct[0]] : 'ABCD'[q.correct[0]]).join(' ');
if (key !== 'B Mito B B Mito B Mito Mito B A') throw new Error('respostas trocadas: ' + key);
for (const q of questions) {
  if ((q.explain || '').length > 400) throw new Error('explicação comprida: ' + q.text);
  if ((q.hint || '').length > 200) throw new Error('dica comprida: ' + q.text);
  if ((q.options || []).some(o => o.length > 120)) throw new Error('opção comprida: ' + q.text);
  if (q.type === 'hangman' && !/^[\p{L} -]{2,30}$/u.test(q.answer)) throw new Error('forca: ' + q.answer);
  if (q.type === 'guess' && [...q.answer.normalize('NFD').replace(/\p{M}/gu, '')].length !== 5) throw new Error('palavra secreta: ' + q.answer);
  if (q.type === 'fill') {
    const blanks = [...q.text.matchAll(/\[\[([^\]]+?)\]\]/g)].map(m => m[1].toLowerCase());
    if (blanks.length < 5 || new Set(blanks).size !== blanks.length || q.options.some(o => blanks.includes(o.toLowerCase()))) throw new Error('completar: ' + q.text.slice(0, 40));
  }
}
// todas as palavras cruzadas têm de entrar na grelha
const cw = buildCrossword(CRUZADAS.map(([word, clue]) => ({ word, clue })));
if (cw.words.length !== CRUZADAS.length) throw new Error(`cruzadas: ficaram de fora ${CRUZADAS.length - cw.words.length} palavras`);
fs.writeFileSync(path.join(__dirname, 'sessao-13.json'), JSON.stringify({ title: 'Sessão 13 · Cópias de segurança, nuvem e dados pessoais', questions }, null, 2));
const n = t => questions.filter(q => q.type === t).length;
console.log('ok', questions.length, '· escolha múltipla', n('mc'), '· cruzadas', n('cross'), `(grelha ${cw.rows}×${cw.cols})`, '· forca', n('hangman'), '· palavra secreta', n('guess'),
  '· batata', n('potato'), '· completar', n('fill'), '· escala', n('scale'), '· nuvem', n('cloud'));
