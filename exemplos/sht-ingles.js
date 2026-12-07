// SHT em inglês (Health and Safety at Work): quiz extra de 12 perguntas + palavras cruzadas com 16 palavras.
// node exemplos/sht-ingles.js  → cria exemplos/sht-ingles.json (um só questionário, pronto a importar)
// A app aceita até 15 palavras por grelha e 5 min por atividade: as 16 palavras ficam em duas grelhas de 8, por tema.
const fs = require('fs'), path = require('path');
const mc = (text, options, c, time = 45) => ({ type: 'mc', text, options, correct: [c], time });
const cross = (text, entries) => ({ type: 'cross', text, time: 300, entries: entries.map(([word, clue]) => ({ word, clue })) });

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

  // ---------- Jogo de palavras: duas grelhas de 8 palavras (5 min cada) ----------
  // (a ordem das palavras dá a grelha mais compacta: cabe bem no telemóvel e no projetor)
  cross('Crossword 1 of 2 · Protection and signs', [
    ['EARMUFF', 'Hearing protection worn over the ears'],
    ['TOECAP', 'The part of a safety boot that protects your toes'],
    ['EXIT', 'A green sign shows where it is'],
    ['HYGIENE', 'Keeps workplaces clean and stops micro-organisms'],
    ['LABEL', 'Always read it before using a chemical'],
    ['BOOTS', 'Safety footwear with a toe cap'],
    ['SIGNS', 'Their shape and colour tell you the message'],
    ['GLOVES', 'They protect your hands from cuts and chemicals'],
  ]),
  cross('Crossword 2 of 2 · Risks and accidents', [
    ['HAZARD', 'A source or situation that can cause harm'],
    ['SPINE', 'Keep it straight when you lift'],
    ['RISK', 'The probability that harm will happen'],
    ['INJURY', 'Physical harm caused by an accident'],
    ['NOISE', 'Unwanted sound, measured in decibels'],
    ['SHOCK', 'What electricity can give you'],
    ['FUMES', 'Solvents and glues release them into the air'],
    ['SLIP', 'A wet floor can make you do this'],
  ]),
];
fs.writeFileSync(path.join(__dirname, 'sht-ingles.json'), JSON.stringify({ title: 'Health and Safety at Work · Extra quiz and crosswords', questions }, null, 2));
console.log('ok', questions.length);
