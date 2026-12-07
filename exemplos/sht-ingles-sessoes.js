// SHT em inglês · Sessão 1 (manhã) e Sessão 2 (tarde): as perguntas 25 a 53 do formador, os 10 rankings
// (pôr os passos pela ordem certa) e jogos com os sinais de segurança (ISO 7010, domínio público, Wikimedia Commons):
//  · «Sign hunt»: encontrar na imagem (uma grelha com os 10 sinais, sem legendas) os sinais de cada tipo;
//  · «Name this sign»: jogo da forca com o sinal como pista.
// node exemplos/sht-ingles-sessoes.js  → cria exemplos/sht-ingles-sessoes.json (um só questionário; as imagens vão
// dentro do ficheiro e a app guarda-as ao importar). A sessão 2 começa na atividade 21.
// Os sinais preparados (fundo branco, 400x400) e a grelha estão em exemplos/sinais/.
const fs = require('fs'), path = require('path');
const img = name => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'sinais', name + '.png')).toString('base64');
const GRID = img('grelha-sinais'), ZONES = require('./sinais/grelha-sinais-zonas.json');

// escolha múltipla: c = a certa (0 = A, 1 = B, 2 = C, 3 = D); a explicação, em inglês simples, aparece com a resposta certa
const mc = (text, options, c, explain) => ({ type: 'mc', text, options, correct: [c], time: 45, explain });
// ranking com ordem certa: os passos vão pela ordem certa e a app baralha-os (nos telemóveis e no ecrã);
// pontos por cada passo no lugar certo
const rank = (text, steps, explain) => ({ type: 'rank', text, options: steps, ordered: true, time: 90, explain });
// caça aos sinais: tocar na grelha os sinais pedidos (um toque por sinal); pontos por cada um encontrado
const hunt = (k, text, signs, explain) => ({ type: 'spot', text: `Sign hunt (${k} of 4): ${text}`, image: GRID, zones: signs.map(s => ZONES[s]), time: 60, explain });
// forca com o sinal como pista
const sign = (k, answer, file, explain) => ({ type: 'hangman', text: `Name this sign (${k} of 10)`, image: img(file), answer, maxWrong: 7, time: 120, explain });

// ---------- SESSION 1 (manhã): perguntas 25 a 38 + 6 rankings ----------
const session1 = [
  mc('Which law covers work accidents and occupational diseases in Portugal?', ['Law 102/2009', 'Law 98/2009', 'Decree-Law 24/2012', 'Decree-Law 141/95'], 1,
    'Law 98/2009 covers what happens after a work accident or an occupational disease: medical treatment, compensation and help to return to work. Law 102/2009 is the general framework for safety and health at work.'),
  mc('According to the WHO, health is…', ['The absence of disease', 'Physical fitness only', 'Complete physical, mental and social well-being', 'Having no accidents'], 2,
    'The World Health Organization defines health as "a state of complete physical, mental and social well-being and not merely the absence of disease or infirmity".'),
  mc('Which medical examination is done after a long absence or an accident?', ['Pre-employment', 'Periodic', 'Occasional', 'Final'], 2,
    'Occasional examinations are done, for example, when a worker comes back after more than 30 days off because of illness or an accident, or when working conditions change. Pre-employment = before starting; periodic = at regular intervals.'),
  mc('Information you give the occupational doctor is…', ['Shared with your colleagues', 'Confidential', 'Sent to your supervisor', 'Published by the company'], 1,
    'Your medical information is protected by medical confidentiality. The employer only receives the result (for example, fit or unfit for the job), never your medical details.'),
  mc('Workplace safety is mainly linked to…', ['Occupational diseases', 'Work accidents', 'Salaries', 'Holidays'], 1,
    'Safety at work is about preventing work accidents, such as falls, cuts and crushing. Occupational hygiene is about preventing occupational diseases.'),
  mc('Occupational hygiene is mainly linked to…', ['Work accidents', 'Occupational diseases', 'Fire drills', 'Training records'], 1,
    'Occupational hygiene controls the agents that can make workers ill over time: noise, vibration, chemicals, dust, heat and micro-organisms.'),
  mc('Which injury is typical of repetitive arm and hand work?', ['Frostbite', 'Epicondylitis', 'Burns', 'Hearing loss'], 1,
    'Epicondylitis ("tennis elbow") is pain and inflammation of the tendons at the elbow. It is caused by repeating the same arm and hand movements many times, for example when cutting or sewing.'),
  mc('Who is responsible for safety and health at work?', ['Only the worker', 'Only the employer', 'Employer and workers together', 'Only the insurer'], 2,
    'The employer must provide safe working conditions, information, training and protection. Workers must follow the safety rules, use the protection provided and report dangers. It is a shared responsibility.'),
  mc('What is the first step of a risk analysis?', ['Buying PPE', 'Identifying the hazards', 'Calculating the costs', 'Writing the report'], 1,
    'You can only control the hazards you have found. After identifying them, you assess and rank the risks and then define preventive measures.'),
  rank('Risk analysis: put the steps in order', ['Identify the hazards', 'Assess probability and severity (R = P × E)', 'Rank the risks', 'Define preventive measures'],
    'First find the hazards, then assess how likely and how serious the harm could be. Ranking the risks shows which ones to deal with first. The preventive measures come last, because they depend on what you found.'),
  mc('Under which Decree-Law are chemical agents at work regulated?', ['Decree-Law 24/2012', 'Decree-Law 182/2006', 'Decree-Law 46/2006', 'Decree-Law 330/93'], 0,
    'Decree-Law 24/2012 protects workers from the risks of chemical agents. The others: 182/2006 is about noise, 46/2006 about vibration and 330/93 about manual handling of loads.'),
  rank('Before using a chemical product: put the steps in order', ['Read the label', 'Check the safety data sheet', 'Make sure there is ventilation', 'Put on the right gloves', 'Close and store the container after use'],
    'The label and the safety data sheet tell you the dangers and which protection to use. Ventilation takes the vapours away and the right gloves protect your skin. Closing the container stops vapours from escaping and prevents spills.'),
  mc('Micro-organisms multiply faster in…', ['Clean environments', 'Dirty environments', 'Cold metal', 'Dry paper'], 1,
    'Dirt, dust, food waste and moisture give bacteria and fungi what they need to grow. Regular cleaning and good personal hygiene stop them from multiplying.'),
  mc('Which safety footwear class adds water resistance to S1?', ['S1', 'S2', 'S3', 'SB'], 1,
    'S2 = S1 + water resistance. S3 = S2 + a puncture-resistant midsole and a cleated sole. SB is the basic class: it only has the toe cap.'),
  rank('Safety footwear classes: from least to most protection', ['S1: toe cap, antistatic, shock-absorbing heel', 'S2: S1 + water resistance', 'S3: S2 + puncture-resistant midsole and cleated sole'],
    'Each class adds protection to the one before. Choose the class for the risk: S3 where there are nails or sharp objects on the floor, S2 where floors are often wet.'),
  mc('What is the order of protection?', ['PPE first, then collective protection', 'Eliminate the risk, then collective protection, then PPE', 'Collective protection only', 'PPE only'], 1,
    'First try to eliminate the risk. If that is not possible, reduce it and use collective protection, which protects everyone at once. PPE is the last line of protection.'),
  rank('Order of protection: from first to last', ['Eliminate the risk', 'Reduce the risk at the source', 'Collective protection (guards, ventilation, noise barriers)', 'Personal protective equipment'],
    'Collective protection protects everyone at the same time. PPE only protects the person who wears it, and only while they wear it, so it comes last: use it when the risk cannot be removed or reduced enough.'),
  rank('Using PPE every day: put the steps in order', ['Choose the right PPE for the risk', 'Check it before use', 'Wear it for the whole exposure', 'Clean and store it', 'Report any defect'],
    'PPE only works if it is right for the risk and in good condition. Taking it off, even for a short time, leaves you unprotected. Report any defect so it can be repaired or replaced.'),
  rank('What to do after an accident: put the steps in order', ['Check the scene is safe', 'Call 112', 'Notify the person in charge', 'Give first aid', 'Mark the area', 'Touch nothing else until the authorities say so'],
    'Check the scene first, so you do not become a second victim (for example, stop the machine). Then leave everything as it is until the authorities say so: they need it to find out what caused the accident.'),
  mc('If a serious accident happens, the report to the ACT must include the worker\'s working time for the last…', ['7 days', '15 days', '30 days', '90 days'], 2,
    'Serious and fatal work accidents must be reported to the ACT (the Portuguese labour inspectorate) within 24 hours. The working time of the last 30 days helps to see if long hours or tiredness played a part.'),
];

// ---------- SESSION 2 (tarde): perguntas 39 a 53 + 4 rankings + jogos com os sinais ----------
const session2 = [
  mc('Which Decree-Law regulates noise at work?', ['Decree-Law 182/2006', 'Decree-Law 46/2006', 'Decree-Law 84/97', 'Decree-Law 348/93'], 0,
    'Decree-Law 182/2006 protects workers from noise. The others: 46/2006 is about vibration, 84/97 about biological agents and 348/93 about personal protective equipment.'),
  mc('Workers exposed to noise should have a hearing test…', ['Never', 'Every year', 'Every 10 years', 'Only after an accident'], 1,
    'A hearing test (audiometry) finds hearing loss early. Hearing damaged by noise does not come back, so it is important to find the problem before it gets worse.'),
  rank('Reducing noise: put the steps in order', ['Identify the noisiest machines', 'Reduce noise at the source or change work organisation', 'Rotate tasks', 'Use hearing protection'],
    'Start with the machines that make the most noise. Reducing noise at the source (quieter machines, maintenance, insulation) protects everyone. Rotating tasks shortens each person\'s exposure. Hearing protection is the last measure.'),
  mc('Which is NOT a source of vibration at work?', ['Poorly adjusted machines', 'Vibrating hand tools', 'Driving vehicles', 'Reading a label'], 3,
    'Vibration comes from badly adjusted or worn machines, hand tools such as drills and grinders (hand-arm vibration) and driving vehicles (whole-body vibration). Reading a label does not vibrate!'),
  mc('Which measure helps against heat stress?', ['Drinking alcohol', 'Drinking water little and often', 'Wearing more clothing', 'Skipping breaks'], 1,
    'In the heat, drink water little and often, even if you are not thirsty, take breaks in a cool place and wear light clothing. Alcohol makes dehydration worse.'),
  mc('Indirect contact with electricity means touching…', ['A live part', 'A part that became live because of a fault', 'A wooden table', 'A battery'], 1,
    'Direct contact: touching a part that is normally live, such as a bare wire. Indirect contact: touching something that is normally safe, like the metal case of a machine, that became live because of a fault. Earthing and residual current devices protect you.'),
  mc('Before cleaning a machine, the correct order is…', ['Clean, then stop', 'Stop, isolate, lock, check, then work', 'Lock, clean, stop', 'Just switch off the light'], 1,
    'Stop, isolate, lock and tag, check, and only then work: this way the machine cannot start while your hands are inside it.'),
  rank('Before cleaning or repairing a machine: put the steps in order', ['Stop the machine', 'Isolate the energy source', 'Lock and tag it', 'Check there is no energy left', 'Start the work'],
    'This is called lockout/tagout. The lock and the tag stop anyone from switching the machine on while you work. Always check that there is no energy left (electricity, pressure, moving parts) before you start.'),
  mc('Which spinal condition is a sideways curve of the spine?', ['Disc herniation', 'Scoliosis', 'Low back pain', 'Tendinitis'], 1,
    'Scoliosis is a sideways curve of the spine (like an S or a C). A disc herniation is when a disc between two vertebrae bulges out and can press on a nerve.'),
  mc('Which Decree-Law regulates the manual handling of loads?', ['Decree-Law 330/93', 'Decree-Law 141/95', 'Decree-Law 24/2012', 'Law 98/2009'], 0,
    'Decree-Law 330/93 sets the rules for manual handling of loads: lifting, carrying, pushing and pulling. The others: 141/95 is about safety signs, 24/2012 about chemical agents and Law 98/2009 about work accidents.'),
  mc('When turning with a load, you should…', ['Twist your back', 'Turn with your feet', 'Drop the load', 'Lift it above your head'], 1,
    'Turn your whole body by moving your feet. Twisting your back while you hold a load is one of the main causes of back injuries.'),
  rank('Safe lifting: put the steps in order', ['Feet firmly on the floor, about 50 cm apart', 'Bend your knees and grip the load', 'Back straight, load close to your body', 'Lift with your legs', 'Turn with your feet, never twist'],
    'Your legs are much stronger than your back. Keeping your back straight and the load close to your body reduces the strain on your spine.'),
  mc('What should be at elbow height in a workstation?', ['The things you use most often', 'The rubbish bin', 'The emergency exit', 'Nothing'], 0,
    'Keep the things you use most often within easy reach, at about elbow height, so you do not have to stretch, bend or raise your arms all the time.'),
  mc('What does a blue circle with white boots mean?', ['Boots are forbidden', 'You must wear safety footwear', 'Boots are for sale', 'Slippery floor'], 1,
    'A blue circle is a mandatory sign: it tells you what you must do or wear. White boots on blue: you must wear safety footwear.'),
  mc('What does a red circle with a diagonal bar mean?', ['You must do it', 'Danger ahead', 'Do not do it', 'Emergency exit'], 2,
    'A red circle with a diagonal bar is a prohibition sign: it tells you what you must NOT do. This one means no smoking.'),
  rank('Reading a safety sign: put the steps in order', ['Look at the shape', 'Look at the colour', 'Read the symbol', 'Act on the message'],
    'Shape and colour tell you the type of sign, even from far away: red circle = prohibition, yellow triangle = warning, blue circle = mandatory, green = emergency, red square = fire-fighting. The symbol gives the exact message.'),
  mc('Panoramic signs are used because…', ['They are cheaper', 'They are easy to see from far away', 'They replace all other signs', 'They glow in the dark'], 1,
    'Panoramic signs are placed so that you can see them from far away and from different directions, for example along a corridor, to find extinguishers and exits quickly.'),
  mc('Which of these must NOT be in the way of fire extinguishers?', ['Signs', 'Boxes and materials', 'Light', 'Walls'], 1,
    'Fire extinguishers must always be visible and easy to reach. Never leave boxes or materials in front of them: in a fire, every second counts.'),
  mc('Which item belongs in the minimum first aid kit?', ['Painkillers', 'Disposable gloves', 'Sleeping pills', 'Antibiotics'], 1,
    'A workplace first aid kit has things like disposable gloves, compresses, bandages, plasters and saline solution, but no medicines. Gloves protect both you and the injured person.'),
  // caça aos sinais (a grelha tem os 10 sinais misturados, sem legendas)
  hunt(1, 'tap the 3 signs that tell you what you MUST wear', ['luvas', 'protecao-auditiva', 'calcado-seguranca'],
    'Blue circles are mandatory signs: they tell you what you must do or wear. Here: gloves, ear protection and safety footwear.'),
  hunt(2, 'tap the 3 signs that warn you of a danger', ['piso-escorregadio', 'eletricidade', 'perigo-geral'],
    'Yellow triangles with a black border are warning signs. Here: slippery floor, electricity and general danger.'),
  hunt(3, 'there is a fire! Tap the 2 signs that help you', ['extintor', 'saida-emergencia'],
    'The red square shows where the fire extinguisher is (fire-fighting sign). The green sign shows the emergency exit. If a fire is not small, do not fight it: get out and call 112.'),
  hunt(4, 'tap the sign that tells you NOT to do something', ['proibido-fumar'],
    'A red circle with a diagonal bar is a prohibition sign: no smoking. Never smoke near flammable products such as glues and solvents.'),
  // forca: o sinal é a pista (pela mesma ordem da grelha)
  sign(1, 'SLIPPERY FLOOR', 'piso-escorregadio', 'Warning sign (yellow triangle): the floor is slippery. Walk carefully, clean up spills straight away and wear non-slip shoes.'),
  sign(2, 'GLOVES', 'luvas', 'Mandatory sign (blue circle): you must wear protective gloves here, for example against cuts or chemicals.'),
  sign(3, 'EMERGENCY EXIT', 'saida-emergencia', 'Emergency sign (green): it shows the way out in an emergency. Keep exits and escape routes clear at all times.'),
  sign(4, 'NO SMOKING', 'proibido-fumar', 'Prohibition sign (red circle with a diagonal bar): smoking is not allowed here.'),
  sign(5, 'EAR PROTECTION', 'protecao-auditiva', 'Mandatory sign (blue circle): you must wear ear protection (earmuffs or ear plugs) in this area.'),
  sign(6, 'ELECTRICITY', 'eletricidade', 'Warning sign (yellow triangle): danger of electricity. Never open electrical panels or touch damaged cables unless you are authorised.'),
  sign(7, 'FIRST AID', 'primeiros-socorros', 'Emergency sign (green): it shows where the first aid kit or the first aid point is.'),
  sign(8, 'FIRE EXTINGUISHER', 'extintor', 'Fire-fighting sign (red square): it shows where the fire extinguisher is. Never block it with boxes or materials.'),
  sign(9, 'GENERAL DANGER', 'perigo-geral', 'Warning sign (yellow triangle) with an exclamation mark: general danger. It comes with a short text underneath that says what the danger is.'),
  sign(10, 'SAFETY FOOTWEAR', 'calcado-seguranca', 'Mandatory sign (blue circle): you must wear safety footwear here.'),
];

const questions = [...session1, ...session2];
// verificações: respostas certas como na lista do formador; rankings com 2 a 6 passos; explicações até 400 carateres
const KEY1 = 'B C C B B B B C B A B B B C', KEY2 = 'A B D B B B B A B A B C B B B';
const letters = list => list.filter(q => q.type === 'mc').map(q => 'ABCD'[q.correct[0]]).join(' ');
if (letters(session1) !== KEY1 || letters(session2) !== KEY2) throw new Error('respostas trocadas: ' + letters(session1) + ' / ' + letters(session2));
for (const q of questions) {
  if (!q.explain || q.explain.length > 400) throw new Error('explicação: ' + q.text);
  if (q.type === 'rank' && !(q.options.length >= 2 && q.options.length <= 6)) throw new Error('ranking: ' + q.text);
  if (q.type === 'spot' && q.zones.some(z => !z)) throw new Error('sinal sem zona: ' + q.text);
}
fs.writeFileSync(path.join(__dirname, 'sht-ingles-sessoes.json'), JSON.stringify({ title: 'Safe Work Challenge · Sessions 1 and 2', questions }, null, 2));
console.log('ok', questions.length, '· sessão 1:', session1.length, '· sessão 2:', session2.length, '(começa na atividade', session1.length + 1 + ')');
