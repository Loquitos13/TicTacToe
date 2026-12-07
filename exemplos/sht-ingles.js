// SHT em inglês (Health and Safety at Work): quiz de 24 perguntas + jogos com 16 palavras
// (palavras cruzadas e adivinha a palavra).
// node exemplos/sht-ingles.js  → cria exemplos/sht-ingles.json (um só questionário, pronto a importar)
// A app aceita até 15 palavras e 5 min por grelha: nas palavras cruzadas, as 16 palavras ficam em duas grelhas de 8, por tema.
const fs = require('fs'), path = require('path');
const mc = (text, options, c, time = 45) => ({ type: 'mc', text, options, correct: [c], time });
const cross = (text, words) => ({ type: 'cross', text, time: 300, entries: words.map(word => ({ word, clue: CLUE[word] })) });
// adivinha a palavra com cores: verde = letra certa no sítio certo, laranja = a letra existe mas noutro sítio,
// vermelho = não existe; a pista fica escondida e só aparece se não acertarem ao fim de 3 tentativas
const guess = (answer, hint, k, n) => ({ type: 'guess', text: `Guess the word: ${answer.length} letters (${k} of ${n})`, answer, maxTries: 6, hint, hintAfter: 3, time: 120 });

// as palavras e as pistas, pela ordem da lista do formador
const WORDS = [
  ['NOISE', 'Unwanted sound, measured in decibels'],
  ['BOOTS', 'Safety footwear with a toe cap'],
  ['GLOVES', 'They protect your hands from cuts and chemicals'],
  ['HAZARD', 'A source or situation that can cause harm'],
  ['RISK', 'The probability that harm will happen'],
  ['LABEL', 'Always read it before using a chemical'],
  ['SPINE', 'Keep it straight when you lift'],
  ['EXIT', 'A green sign shows where it is'],
  ['FUMES', 'Solvents and glues release them into the air'],
  ['SLIP', 'A wet floor can make you do this'],
  ['SHOCK', 'What electricity can give you'],
  ['INJURY', 'Physical harm caused by an accident'],
  ['EARMUFF', 'Hearing protection worn over the ears'],
  ['HYGIENE', 'Keeps workplaces clean and stops micro-organisms'],
  ['TOECAP', 'The part of a safety boot that protects your toes'],
  ['SIGNS', 'Their shape and colour tell you the message'],
];
const CLUE = Object.fromEntries(WORDS);

const questions = [
  // ---------- Extra quiz (a resposta certa é o 3.º argumento: 0 = A, 1 = B, 2 = C, 3 = D) ----------
  mc('What does a yellow triangle with a black border mean?', ['You must do something', 'There is a danger', 'Emergency exit', 'Fire equipment'], 1),
  mc('Which emergency number do you call in Portugal and the rest of Europe?', ['911', '115', '112', '999'], 2),
  mc('Which class of safety footwear has a puncture-resistant midsole?', ['S1', 'S2', 'S3', 'All classes'], 2),
  mc('What is the first thing to do when you see an accident?', ['Move the victim', 'Check that the scene is safe', 'Take a photo', 'Go back to work'], 1),
  mc('Which of these is a psychosocial risk?', ['Slippery floor', 'Solvent fumes', 'Constant time pressure', 'Noise'], 2),
  mc('What is the best way to protect workers from noise?', ['Give everyone ear plugs', 'Reduce the noise at the source', 'Work faster', 'Turn up the radio'], 1),
  mc('How do chemicals most often enter the body at work?', ['Through the hair', 'By breathing them in', 'Through clothing only', "They can't enter"], 1),
  mc('Who pays for personal protective equipment?', ['The worker', 'The employer', 'The insurer', 'The government'], 1),
  mc('What should you do with an empty container that has no label?', ['Use it for glue', 'Guess what was inside', "Don't use it, and report it", 'Use it for water'], 2),
  mc('When lifting a load, where should the load be?', ['Far from your body', 'Close to your body', 'Above your head', 'On one side only'], 1),
  mc('What does a green sign show?', ['A danger', 'A prohibition', 'An exit or first aid', 'Fire equipment'], 2),
  mc('Which injury is common in the sewing section?', ['Burns', 'Tendinitis', 'Frostbite', 'Electric shock'], 1),
  // respostas 13 a 24: B B B C C B C B D B B B
  mc('Which law sets the general framework for safety and health at work in Portugal?', ['Law 98/2009', 'Law 102/2009', 'Decree-Law 330/93', 'Decree-Law 182/2006'], 1),
  mc('What does R = P × E mean?', ['Risk = Price × Equipment', 'Risk = Probability × Severity', 'Risk = People × Exposure', 'Risk = Pressure × Energy'], 1),
  mc('What is homeothermy?', ['A type of heater', 'The body keeping its temperature stable at about 37 °C', 'A heat stress symptom', 'A cold-room procedure'], 1),
  mc('Which of these is a symptom of exposure to cold?', ['Heavy sweating', 'Dizziness', 'Chilblains', 'Red, hot skin'], 2),
  mc('Electrocution is…', ['A light tingling', 'Static electricity', 'An electrical accident that causes death', 'A burn from a hot surface'], 2),
  mc('What is a "hand-arm vibration syndrome" caused by?', ['Loud music', 'Vibrating tools used for long periods', 'Heavy lifting', 'Cold water'], 1),
  mc('What shape and colour is a fire-fighting sign?', ['Blue circle', 'Yellow triangle', 'Red square or rectangle', 'Green square'], 2),
  mc('What must happen to a first aid item after it is used?', ['Nothing', 'It is replaced straight away', 'It is replaced once a year', 'It is thrown away with the kit'], 1),
  mc('Which of these is NOT a route by which chemicals enter the body?', ['Inhalation', 'Skin contact', 'Ingestion', 'Hearing'], 3),
  mc('What is the main idea of ergonomics?', ['The worker adapts to the machine', 'The workstation adapts to the worker', 'Work faster', 'Use more machines'], 1),
  mc('What is an "in itinere" accident?', ['An accident during a break', 'An accident on the way between home and work', 'An accident abroad', 'An accident with a vehicle at work only'], 1),
  mc('Which pictogram warns that a product is flammable?', ['Skull and crossbones', 'Flame', 'Exclamation mark', 'Dead tree and fish'], 1),

  // ---------- Jogo 1: palavras cruzadas, duas grelhas de 8 palavras (5 min cada) ----------
  // (esta ordem das palavras dá a grelha mais compacta: cabe bem no telemóvel e no projetor)
  cross('Crossword 1 of 2 · Protection and signs', ['EARMUFF', 'TOECAP', 'EXIT', 'HYGIENE', 'LABEL', 'BOOTS', 'SIGNS', 'GLOVES']),
  cross('Crossword 2 of 2 · Risks and accidents', ['HAZARD', 'SPINE', 'RISK', 'INJURY', 'NOISE', 'SHOCK', 'FUMES', 'SLIP']),

  // ---------- Jogo 2: adivinha a palavra (as mesmas 16 palavras; 2 min cada; o formador escolhe quantas faz) ----------
  ...WORDS.map(([w, h], k) => guess(w, h, k + 1, WORDS.length)),
];
fs.writeFileSync(path.join(__dirname, 'sht-ingles.json'), JSON.stringify({ title: 'Health and Safety at Work · Extra quiz and word games', questions }, null, 2));
console.log('ok', questions.length);
