// Sessão 14 · três questionários para a mesma sessão (mesmo código, os formandos não voltam a entrar):
//   1.ª parte — RGPD e proteção de dados: as perguntas da apresentação (diagnóstico, quizzes, mito ou facto, quiz final)
//   2.ª parte — Revisão de todos os temas da UC 00294 (38 perguntas, duas por tema), antes da avaliação final
//   3.ª parte — Avaliação final (23 perguntas, 5 com imagem): tempo geral, cada um ao seu ritmo, pode voltar atrás e mudar
// node exemplos/sessao-14.js  → cria exemplos/sessao-14.json, sessao-14-revisao.json e sessao-14-avaliacao.json (prontos a importar)
// Na sessão: abre a 1.ª parte e, no intervalo, «📚 Questionário» → Revisão, e depois «📚 Questionário» → Avaliação final.
const fs = require('fs'), path = require('path');
const poll = (text, options, time = 60) => ({ type: 'mc', poll: true, text, options, correct: [], time });
const mc = (text, options, c, explain, time = 60) => ({ type: 'mc', text, options, correct: [c], time, ...(explain ? { explain } : {}) });
const mf = (text, c, explain) => mc('Mito ou facto? ' + text, ['Mito', 'Facto'], c, explain, 30);
const L = 'ABCD';

// =====================================================================================================
// 1.ª parte · RGPD e proteção de dados (as perguntas e as explicações são as da lista da sessão)
// =====================================================================================================
const rgpd = [
  // diagnóstico · votação (não há resposta certa)
  poll('Quando lhe pedem o NIF ou a data de nascimento numa loja, o que costuma fazer?',
    ['Dou sempre, sem perguntar', 'Pergunto para que serve', 'Só dou se for obrigatório', 'Nunca pensei nisso']),
  // quiz 1 · o que é um dado pessoal?
  mc('Qual destas informações é um dado pessoal?',
    ['O NIF da Oficina Norte, Lda.', 'O email geral info@oficina.pt', 'A matrícula do carro de um cliente', 'O preço de uma revisão'], 2,
    'Pela matrícula chega-se ao dono do carro. Os dados de uma empresa não são dados pessoais.'),
  // mito ou facto 1
  mf('«O RGPD só se aplica às grandes empresas.»', 0,
    'É mito: aplica-se a qualquer organização que trate dados pessoais, desde um trabalhador independente a uma escola ou uma câmara.'),
  // quiz 2 · base legal
  mc('A oficina pede o nome e o telemóvel do cliente para fazer a reparação que ele encomendou. Qual é a base legal?',
    ['Consentimento', 'Contrato', 'Interesses vitais', 'Interesse público'], 1,
    'Os dados são necessários para cumprir o serviço pedido, por isso não é preciso pedir consentimento.'),
  // mito ou facto 2
  mf('«Uma caixa já marcada a dizer “Aceito receber promoções” vale como consentimento.»', 0,
    'É mito: o consentimento exige um ato claro da pessoa. Caixas pré-marcadas não contam.'),
  // quiz 3 · direitos
  mc('Um cliente pede uma cópia dos dados que a oficina tem sobre ele. O que deve acontecer?',
    ['A oficina pode cobrar 20 €', 'Responde-se no prazo de um mês, de graça', 'Só responde se ele for lá pessoalmente', 'Não tem de responder'], 1,
    'O exercício dos direitos é gratuito. O prazo é de um mês, prolongável por mais dois se a pessoa for avisada.'),
  // mito ou facto 3
  mf('«Se um cliente pedir para apagar os dados, a oficina tem de apagar também as faturas.»', 0,
    'É mito: as faturas guardam-se pelo prazo que a lei fiscal obriga. Apaga-se o que já não é necessário, como os dados usados para promoções.'),
  // quiz 4 · violação de dados
  mc('A Marta enviou por engano a lista de clientes a um fornecedor. Qual é o primeiro passo?',
    ['Conter o problema: pedir ao fornecedor que apague o email', 'Esperar para ver se alguém se queixa', 'Apagar a lista da oficina', 'Mudar de email'], 0,
    'Primeiro contém-se e avalia-se o risco. Se houver risco, notifica-se a CNPD até 72 horas depois de saber.'),
  // quiz final · pergunta 1
  mc('Onde se faz uma queixa à CNPD?',
    ['Só por carta registada', 'Online, no site da CNPD, de graça', 'Num balcão do banco', 'Na polícia'], 1,
    'Em www.cnpd.pt › Cidadãos › Participações.'),
  // quiz final · pergunta 2
  mc('Qual é a diferença entre pseudonimizar e anonimizar?',
    ['Com a pseudonimização, a chave permite saber quem é; com a anonimização, já não é possível', 'São a mesma coisa', 'Anonimizar é trocar o nome por um código', 'Pseudonimizar apaga os dados'], 0),
];
// confere com a lista da sessão: C · Mito · B · Mito · B · Mito · A · B · A
const keyR = rgpd.filter(q => !q.poll).map(q => q.options.length === 2 ? q.options[q.correct[0]] : L[q.correct[0]]).join(' ');
if (keyR !== 'C Mito B Mito B Mito A B A') throw new Error('RGPD: respostas trocadas: ' + keyR);

// =====================================================================================================
// 2.ª parte · Revisão de todos os temas (do documento do formador: 38 perguntas, duas por cada um dos 19 temas)
// Quiz normal, como na apresentação: o formador avança à mão e vê a sondagem e quem respondeu.
// =====================================================================================================
const V = 0, F = 1;
const tf = (text, c) => ({ type: 'tf', text, correct: [c], time: 30 });
const esc4 = (text, options, letter) => mc(text, options, L.indexOf(letter), null, 45);
// palavra secreta: as duas dicas à vista desde o início (no texto da pergunta), sem dica escondida
const secreta = (letters, d1, d2, answer) => ({ type: 'guess', text: `Palavra secreta de ${letters} letras · Dica 1: ${d1} Dica 2: ${d2}`, answer, maxTries: 6, time: 120 });
const ligar = (text, pairs) => ({ type: 'match', text, pairs: pairs.map(([left, right]) => ({ left, right })), time: 90 });
const LIXO = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'revisao-lixo.png')).toString('base64');

const revisao = [
  // 1. Tecnologias e ferramentas digitais
  tf('O Word e o Excel são exemplos de software (programas).', V),
  esc4('Qual destes é um navegador de Internet?', ['Bloco de Notas', 'Calculadora', 'Excel', 'Google Chrome'], 'D'),
  // 2. Meios de comunicação digital
  tf('O que se publica numa rede social pode ser visto e partilhado por muitas pessoas, mesmo depois de apagado.', V),
  esc4('Recebe uma mensagem de um número desconhecido a dizer que ganhou um prémio e a pedir os seus dados. O mais provável é ser:',
    ['Uma burla', 'Uma mensagem do formador', 'Um prémio verdadeiro', 'Uma mensagem do banco'], 'A'),
  // 3. Código de conduta
  tf('Antes de publicar uma fotografia de um colega, deve pedir-lhe autorização.', V),
  secreta(9, 'Conjunto de regras de boa educação na Internet.', 'Junta as palavras «net» e «etiqueta».', 'NETIQUETA'),
  // 4. Regras de comunicação
  esc4('Num grupo de mensagens da empresa, a sua resposta só interessa a uma pessoa. O que deve fazer?',
    ['Não responder', 'Responder a todos', 'Responder só a essa pessoa', 'Responder em maiúsculas'], 'C'),
  tf('Num email de trabalho, deve começar com um cumprimento e terminar com o seu nome.', V),
  // 5. Proteção e privacidade de dados pessoais
  esc4('Uma aplicação de lanterna pede acesso aos seus contactos. O que faz?',
    ['Aceita tudo', 'Recusa, porque a lanterna não precisa disso para funcionar', 'Envia os contactos ao fabricante', 'Partilha a aplicação com os amigos'], 'B'),
  tf('Pode recusar os cookies que não são necessários para o site funcionar.', V),
  // 6. Práticas seguras
  esc4('Num site onde vai pagar, o endereço deve começar por:', ['www.', 'ftp://', 'abc://', 'https://'], 'D'),
  tf('Não vale a pena instalar as atualizações do telemóvel, porque só mudam o aspeto.', F),
  // 7. Palavras-chave seguras
  esc4('O que é a validação em dois passos?',
    ['Ter duas contas', 'Uma segunda prova além da palavra-passe, por exemplo um código no telemóvel', 'Mudar a palavra-passe duas vezes por ano', 'Escrever a palavra-passe duas vezes'], 'B'),
  tf('Pode dar o código que recebeu por SMS a alguém que diz ser do «suporte técnico».', F),
  // 8. Aplicações de produtividade
  tf('Num evento do calendário, pode acrescentar um lembrete para ser avisado antes da reunião.', V),
  esc4('Onde guarda o telefone e o email de um cliente para os encontrar depressa?',
    ['Nos Contactos', 'No ambiente de trabalho', 'Na Reciclagem', 'Num papel na secretária'], 'A'),
  // 9. Trabalho colaborativo, partilha e permissões
  ligar('Ligue cada necessidade à ferramenta certa num documento Google.', [
    ['Ver quem alterou o documento e voltar a uma versão antiga', 'Histórico de versões'],
    ['Pedir a um colega que reveja uma frase', 'Comentário'],
    ['Dar acesso ao documento a um colega', 'Partilhar']]),
  tf('Quando dois colegas editam o mesmo documento Google ao mesmo tempo, as alterações aparecem aos dois.', V),
  // 10. Pesquisa e motores de busca
  esc4('Na pesquisa do Google, que sinal se põe antes de uma palavra para a excluir dos resultados?',
    ['= (igual)', '+ (mais)', '- (menos)', '* (asterisco)'], 'C'),
  tf('Se uma notícia aparece em muitos grupos de mensagens, é porque é verdadeira.', F),
  // 11. Correio eletrónico
  secreta(5, 'Ficheiro que se junta a um email, como uma fatura em PDF.', 'O seu ícone é um clipe.', 'ANEXO'),
  esc4('Um email diz que é do seu banco, mas o remetente é banco-seguranca@gmail.com. O que faz?',
    ['Reencaminha para os colegas', 'Clica no link para confirmar', 'Responde com os dados pedidos', 'Desconfia, não clica em nada e contacta o banco pelos contactos oficiais'], 'D'),
  // 12. Processamento de texto
  ligar('Ligue cada atalho do teclado ao que faz.', [['Ctrl + C', 'Copiar'], ['Ctrl + V', 'Colar'], ['Ctrl + P', 'Imprimir']]),
  tf('A verificação ortográfica ajuda a encontrar erros de escrita no documento.', V),
  // 13. Folha de cálculo
  esc4('Numa folha de cálculo, a célula B3 está:', ['Na coluna B e na linha 3', 'Na folha 3', 'Na página B', 'Na linha B e na coluna 3'], 'A'),
  { type: 'fill', text: 'Funções da folha de cálculo: A função [[SOMA]] adiciona os valores, a função [[MÉDIA]] calcula a média e a função [[SE]] escolhe entre duas respostas, conforme uma condição.',
    options: ['COR', 'IMPRIMIR'], time: 90 },
  // 14. Proteção de dados na folha de cálculo
  tf('Numa folha partilhada, pode proteger um intervalo de células para que só algumas pessoas o possam alterar.', V),
  esc4('Quer que uma folha com cálculos auxiliares não apareça a quem usa o ficheiro, sem a apagar. O que faz?',
    ['Pinta a folha de branco', 'Apaga a folha', 'Oculta a folha', 'Imprime a folha'], 'C'),
  // 15. Apresentações eletrónicas
  esc4('Para que serve o botão Apresentar numa apresentação?', ['Mudar o tipo de letra', 'Mostrar os diapositivos em ecrã inteiro', 'Apagar os diapositivos', 'Enviar por email'], 'B'),
  tf('Quanto mais texto tiver um diapositivo, melhor se percebe a apresentação.', F),
  // 16. Arquivo (ordenar: aqui pela ordem certa; no telemóvel aparecem baralhadas)
  { type: 'rank', ordered: true, text: 'Ponha por ordem as fases por que passa um documento no arquivo, da primeira para a última.', time: 60,
    options: ['Arquivo corrente (usa-se todos os dias)', 'Arquivo intermédio (o assunto terminou, mas ainda pode ser pedido)', 'Arquivo definitivo (guarda-se para sempre)'] },
  tf('Num nome de ficheiro, é melhor evitar espaços e acentos.', V),
  // 17. Sistema de gestão de arquivo
  esc4('No Google Drive, onde vê quem mudou o nome ou moveu um ficheiro?',
    ['No Lixo', 'Na barra de pesquisa', 'Em Armazenamento', 'No separador Atividade, em Ver detalhes'], 'D'),
  // (a app não liga aos acentos ao escrever: escreve-se VERSOES e, no fim, aparece VERSÕES)
  secreta(7, 'No Google Docs, em Ficheiro › Histórico de …, pode voltar a um texto antigo.', 'Escreve-se sem acento.', 'VERSÕES'),
  // 18. Armazenamento de dados (toca-se na linha do C · Restaurar; medida nos píxeis da imagem, 490 × 560)
  { type: 'spot', text: 'Apagou um ficheiro por engano e foi ao Lixo do Google Drive. Em que letra carrega para o recuperar?', image: LIXO, time: 45,
    zones: [{ x: 100 / 490, y: 458 / 560, w: 370 / 490, h: 40 / 560 }], explain: 'C · Restaurar: o ficheiro volta para onde estava.' },
  tf('Se um documento importante está guardado numa pen, já não precisa de outra cópia.', F),
  // 19. RGPD e dados pessoais
  esc4('Quem fiscaliza o cumprimento do RGPD em Portugal?',
    ['O banco', 'A CNPD (Comissão Nacional de Proteção de Dados)', 'A empresa de telecomunicações', 'A câmara municipal'], 'B'),
  secreta(10, 'Tornar os dados impossíveis de ligar a uma pessoa, nem mesmo com uma chave.', 'Começa por ANONIM.', 'ANONIMIZAR'),
];

// confere com o documento do formador: as respostas, os tipos e o número de letras das palavras secretas
const answerOf = q => q.type === 'tf' ? (q.correct[0] ? 'F' : 'V') : q.type === 'mc' ? L[q.correct[0]] : q.type === 'guess' ? q.answer : q.type.toUpperCase();
const keyV = revisao.map(answerOf).join(' ');
const expected = 'V D V A V NETIQUETA C V B V D F B F V A MATCH V C F ANEXO D MATCH V A FILL V C B F RANK V D VERSÕES SPOT F B ANONIMIZAR';
if (keyV !== expected) throw new Error('Revisão: respostas trocadas:\n' + keyV + '\n' + expected);
const count = t => revisao.filter(q => q.type === t).length;
const want = { tf: 15, mc: 14, guess: 4, match: 2, rank: 1, fill: 1, spot: 1 };
for (const [t, n] of Object.entries(want)) if (count(t) !== n) throw new Error(`Revisão: ${t} = ${count(t)} (devia ser ${n})`);
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '');
for (const q of revisao.filter(q => q.type === 'guess')) {
  const n = +/de (\d+) letras/.exec(q.text)[1];
  if (plain(q.answer).length !== n) throw new Error('palavra secreta: ' + q.answer);
}
for (const q of [...rgpd, ...revisao]) {
  if ((q.explain || '').length > 400) throw new Error('explicação comprida: ' + q.text);
  if ((q.options || []).some(o => o.length > 120)) throw new Error('opção comprida: ' + q.text);
  if (q.type === 'match' && q.pairs.some(p => p.left.length > 150 || p.right.length > 150)) throw new Error('correspondência: ' + q.text);
}

// =====================================================================================================
// 3.ª parte · Avaliação final (23 perguntas; as 5 de «encontrar o erro» têm a imagem na pergunta)
// Tudo automático: cada formando recebe as perguntas no telemóvel e responde ao seu ritmo, com tempo geral;
// pode voltar atrás e mudar as respostas até entregar. No fim vê a nota (0 a 20) e as respostas certas.
// =====================================================================================================
const png = f => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, f)).toString('base64');
// encontrar o erro: escolha múltipla com a imagem (as letras A a D das imagens são as das opções; as opções não se baralham)
const erro = (file, text, options, letter) => ({ ...mc(text, options, L.indexOf(letter), null, 60), image: png(file) });
const completar = (text, extra) => ({ type: 'fill', text, options: extra, time: 90 });
const ordenar = (text, steps) => ({ type: 'rank', ordered: true, text, options: steps, time: 60 }); // pela ordem certa; no telemóvel aparecem baralhados

const avaliacao = [
  // 1
  tf('O teclado, o rato e o ecrã fazem parte do hardware de um computador.', V),
  // 2 (escreve-se PLAGIO, a app não liga aos acentos; na solução aparece PLÁGIO)
  secreta(6, 'Copiar o trabalho de outra pessoa e apresentá-lo como seu, sem dizer quem é o autor.', 'Começa por P e tem 6 letras.', 'PLÁGIO'),
  // 3
  erro('avaliacao-diapositivo.png', 'Este diapositivo vai ser mostrado numa apresentação. O que está mal?',
    ['O título é demasiado curto', 'Tem texto a mais, letra pequena e cores que se leem mal', 'Falta o número do diapositivo', 'Devia ter mais texto'], 'B'),
  // 4
  ligar('Ligue cada situação ao meio de comunicação mais indicado.', [
    ['Uma reunião à distância, a ver as pessoas', 'Videochamada'],
    ['Enviar um documento formal a um cliente', 'Email'],
    ['Uma pergunta rápida a um colega', 'Mensagem instantânea']]),
  // 5
  completar('Num email de trabalho, o [[assunto]] resume o tema da mensagem em poucas palavras. Para enviar o mesmo email a muitos clientes sem mostrar os endereços uns dos outros, usa-se o campo [[Bcc]]. Antes de abrir um [[anexo]] que não esperava, confirma-se com quem o enviou.',
    ['link', 'Para', 'título']),
  // 6
  secreta(8, 'Mensagem falsa que tenta roubar palavras-passe ou os dados do cartão.', 'Palavra inglesa que soa como «pesca». Tem 8 letras.', 'PHISHING'),
  // 7
  mc('Qual destas palavras-passe é mais segura?', ['123456', 'maria1990', 'password', 'Bicicleta-azul-no-telhado-7'], 3, null, 45),
  // 8
  erro('avaliacao-email.png', 'A Marta vai enviar este email a 180 clientes. Onde está o erro?',
    ['Os endereços de todos os clientes estão no campo Para, à vista de todos', 'O assunto não diz o tema', 'A mensagem não tem cumprimentos', 'O botão Enviar está no sítio errado'], 'A'),
  // 9
  ligar('Ligue cada tarefa à aplicação que a ajuda a fazer.', [
    ['Marcar uma reunião com data e hora', 'Calendário'],
    ['Lembrar o que há para fazer', 'Lista de tarefas'],
    ['Guardar telefones e emails', 'Contactos']]),
  // 10
  secreta(8, 'O acesso geral certo, no Google Drive, para uma pasta com dados de clientes.', 'Só as pessoas adicionadas conseguem abrir. Tem 8 letras.', 'RESTRITO'),
  // 11
  ligar('Na partilha de um ficheiro, ligue cada acesso ao que a pessoa pode fazer.', [
    ['Leitor', 'Só vê o ficheiro'],
    ['Comentador', 'Vê e deixa comentários'],
    ['Editor', 'Vê e pode alterar o ficheiro']]),
  // 12
  tf('Com «Qualquer pessoa com o link», quem receber a ligação consegue abrir o ficheiro, mesmo sem ter sido convidado.', V),
  // 13
  ordenar('Ponha por ordem os passos para partilhar uma pasta do Google Drive com um colega, só para ele ver.',
    ['Clicar com o botão direito na pasta', 'Escolher Partilhar', 'Escrever o email do colega', 'Escolher o acesso Leitor', 'Carregar em Enviar']),
  // 14
  mc('Numa pesquisa no Google, para procurar uma frase exata, escreve-se a frase entre:', ['Aspas " "', 'Parênteses ( )', 'Asteriscos * *', 'Pontos . .'], 0, null, 45),
  // 15
  erro('avaliacao-formula.png', 'A célula C10 devia mostrar o total do stock, mas mostra #NAME?. Olhe para a fórmula, ao lado de fx. Qual é o erro?',
    ['Falta pintar a célula', 'O nome da função está errado: devia ser SOMA e não SOMAR', 'A folha tem linhas a mais', 'O ficheiro não foi guardado'], 'B'),
  // 16 (o = e o # são palavras do banco como as outras)
  completar('No processador de texto, o atalho Ctrl + [[Z]] desfaz a última ação. Para enviar um documento que abre igual em qualquer computador, guarda-se em [[PDF]]. Na folha de cálculo, uma fórmula começa sempre pelo sinal [[=]]. A [[validação]] de dados faz com que uma célula só aceite valores certos, por exemplo de uma lista.',
    ['#', 'C', 'formatação', 'MP3']),
  // 17
  erro('avaliacao-pasta.png', 'Nesta pasta do Google Drive, que ficheiro é uma cópia repetida de outro?',
    ['ata reuniao.docx', 'Cópia de ata reuniao.docx', 'ferias equipa.xlsx', 'IMG_20270203_0915.jpg'], 'B'),
  // 18
  mc('No Google Drive, chegou a versão corrigida de uma fatura. Para manter o mesmo ficheiro e a mesma ligação, usa-se:',
    ['Fazer uma cópia do ficheiro', 'Apagar e carregar o novo', 'Mudar o nome do ficheiro', 'Gerir versões › Carregar nova versão'], 3, null, 45),
  // 19
  secreta(13, 'Trocar o nome de uma pessoa por um código, por exemplo CLI-001, e guardar a chave à parte.', 'Começa por PSEUDO e tem 13 letras.', 'PSEUDONIMIZAR'),
  // 20
  erro('avaliacao-clientes.png', 'Esta lista vai ser enviada a outra empresa, só para analisar as vendas. Onde está o erro?',
    ['Tem nomes, NIF e telemóveis: devia ter códigos no lugar das pessoas', 'A coluna do serviço não devia existir', 'Os valores deviam estar sem cêntimos', 'O título é comprido'], 'A'),
  // 21
  ordenar('Uma empresa descobre uma violação de dados com risco para os clientes. Ponha os passos pela ordem certa.',
    ['Conter o problema', 'Avaliar o risco', 'Notificar a CNPD, até 72 horas depois de saber', 'Avisar as pessoas, se o risco for elevado']),
  // 22
  completar('A regra das cópias de segurança é [[3]]-2-1. No Google Drive, os ficheiros apagados ficam no lixo durante [[30]] dias. Quando há uma violação de dados com risco, a empresa avisa a CNPD até [[72]] horas depois de saber. Quando um cliente pede uma cópia dos seus dados, a empresa responde em um [[mês]].',
    ['24', '5', '7', 'ano']),
  // 23
  tf('Antes de publicar uma fotografia, deve verificar se no fundo aparecem documentos, moradas ou outras pessoas.', V),
];
// confere com a lista da avaliação: as respostas, os tipos, as palavras dos espaços e o número de letras
const keyA = avaliacao.map(answerOf).join(' ');
const expectedA = 'V PLÁGIO B MATCH FILL PHISHING D A MATCH RESTRITO MATCH V RANK A B FILL B D PSEUDONIMIZAR A RANK FILL V';
if (keyA !== expectedA) throw new Error('Avaliação: respostas trocadas:\n' + keyA + '\n' + expectedA);
const countA = t => avaliacao.filter(q => q.type === t).length;
const wantA = { tf: 3, guess: 4, mc: 8, match: 3, fill: 3, rank: 2 };
for (const [t, n] of Object.entries(wantA)) if (countA(t) !== n) throw new Error(`Avaliação: ${t} = ${countA(t)} (devia ser ${n})`);
if (avaliacao.filter(q => q.image).length !== 5) throw new Error('Avaliação: faltam imagens');
const blanks = q => [...q.text.matchAll(/\[\[([^\]]+?)\]\]/g)].map(m => m[1]).join(' · ');
const fills = avaliacao.filter(q => q.type === 'fill').map(blanks).join(' | ');
if (fills !== 'assunto · Bcc · anexo | Z · PDF · = · validação | 3 · 30 · 72 · mês') throw new Error('Avaliação: espaços trocados: ' + fills);
for (const q of avaliacao.filter(q => q.type === 'guess')) {
  const n = +/de (\d+) letras/.exec(q.text)[1];
  if (plain(q.answer).length !== n) throw new Error('palavra secreta: ' + q.answer);
}
for (const q of avaliacao) {
  if ((q.options || []).some(o => o.length > 120)) throw new Error('opção comprida: ' + q.text);
  if (q.type === 'match' && q.pairs.some(p => p.left.length > 150 || p.right.length > 150)) throw new Error('correspondência: ' + q.text);
}

// as opções com que cada questionário abre no painel (ficam guardadas no questionário; podem mudar-se ao abrir)
// · RGPD: como nas outras sessões (manual, sondagem, resposta certa e ranking depois de cada pergunta)
// · Revisão: o mesmo, e com «quem respondeu» (as fotografias de quem escolheu cada opção)
const base = { sFinal: false, sMode: 'manual', sRevEach: true, sPoll: true, sRanking: 'each' };
fs.writeFileSync(path.join(__dirname, 'sessao-14.json'), JSON.stringify({ title: 'Sessão 14 · RGPD e proteção de dados', setup: { ...base, sWho: false }, questions: rgpd }, null, 2));
fs.writeFileSync(path.join(__dirname, 'sessao-14-revisao.json'), JSON.stringify({ title: 'Sessão 14 · Revisão de todos os temas (UC 00294)', setup: { ...base, sWho: true }, questions: revisao }, null, 2));
// · Avaliação final: 🎓 Avaliação final com ⏳ tempo geral de 30 min (cada um ao seu ritmo, pode voltar atrás e mudar
//   as respostas até entregar), nota de 0 a 20 e respostas certas no fim, sem ranking, sem baralhar (as letras das imagens)
const exame = { sFinal: true, sFinT: 'exam', sFinMin: 30, sFinAns: true, sGrade: true, sGradeScale: '20', sMode: 'exam', sRevEach: false, sRevEnd: true,
  sPoll: false, sSpeed: false, sHide: false, sRanking: 'none', sTeams: false, sShuffle: false, sWho: true };
fs.writeFileSync(path.join(__dirname, 'sessao-14-avaliacao.json'), JSON.stringify({ title: 'Sessão 14 · Avaliação final (UC 00294)', setup: exame, questions: avaliacao }, null, 2));
console.log('ok · RGPD', rgpd.length, 'perguntas (votação 1, escolha múltipla 6, mito ou facto 3)',
  '· Revisão', revisao.length, 'perguntas:', Object.keys(want).map(t => `${t} ${count(t)}`).join(', '),
  '· Avaliação', avaliacao.length, 'perguntas:', Object.keys(wantA).map(t => `${t} ${countA(t)}`).join(', '), '(5 com imagem)');
