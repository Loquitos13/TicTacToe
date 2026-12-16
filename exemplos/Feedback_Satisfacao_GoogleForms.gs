/**
 * Cria no Google Forms o «Questionário de satisfação» (o mesmo modelo do separador 💬 Feedback da app).
 * Como usar: script.google.com → Novo projeto → apague o que lá está → cole este ficheiro todo →
 * Guardar → Executar → autorize com a sua conta Google.
 * No fim, em «Registo de execução», aparecem o link para os formandos e o link para editar.
 */
function myFunction() { criarFeedback(); }

function criarFeedback() {
  var TITULO = 'Questionário de satisfação';
  var form = FormApp.create(TITULO);
  form.setTitle(TITULO)
    .setDescription('Pode responder de forma anónima: o nome é opcional. As respostas servem só para melhorar as próximas formações. ' +
      'Responda de 1 a 5, em que 1 = Discordo totalmente e 5 = Concordo totalmente.')
    .setCollectEmail(false)
    .setAllowResponseEdits(false)
    .setShowLinkToRespondAgain(false)
    .setPublishingSummary(false)
    .setConfirmationMessage('Obrigado pela sua opinião!');
  // contas de empresa (Google Workspace): deixar responder sem iniciar sessão na empresa
  try { form.setRequireLogin(false); } catch (e) {}

  form.addTextItem().setTitle('Nome (opcional)').setRequired(false);

  [
    'Os conteúdos da formação foram úteis para o meu dia a dia.',
    'Os temas foram explicados de forma clara e fácil de perceber.',
    'As atividades, os quizzes e os jogos ajudaram-me a aprender.',
    'Os vídeos e os manuais ajudaram-me a perceber a matéria.',
    'O formador esclareceu as dúvidas quando foi preciso.',
    'O ritmo das sessões foi adequado para mim.',
    'As sessões no Zoom correram sem grandes problemas técnicos.',
    'Sinto-me mais à vontade a usar aplicações digitais depois desta formação.'
  ].forEach(function (t, i) {
    form.addScaleItem().setTitle((i + 1) + '. ' + t).setBounds(1, 5)
      .setLabels('Discordo totalmente', 'Concordo totalmente').setRequired(true);
  });

  form.addParagraphTextItem().setTitle('Comentários ou sugestões (opcional)').setRequired(false);

  try { if (form.setPublished) form.setPublished(true); } catch (e) {}
  var link = form.getPublishedUrl();
  try { link = form.shortenFormUrl(link); } catch (e) {}
  Logger.log('Link para os formandos: ' + link);
  Logger.log('Link para editar: ' + form.getEditUrl());
}
