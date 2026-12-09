// Músicas do formador: reconhecer o tipo de áudio pelos bytes e o id dos links do YouTube (correm com: npm test)
const test = require('node:test');
const assert = require('node:assert/strict');
const { audioExt, youtubeId } = require('../musicas');

const head = (start, size = 16) => { const b = Buffer.alloc(size); Buffer.from(start, 'latin1').copy(b); return b; };

test('reconhece o áudio pelos primeiros bytes e recusa o resto', () => {
  assert.equal(audioExt(head('ID3\x04')), 'mp3');
  assert.equal(audioExt(Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0])), 'mp3');   // MPEG camada III sem ID3
  assert.equal(audioExt(Buffer.from([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0, 0, 0, 0, 0])), 'aac');   // AAC (ADTS)
  assert.equal(audioExt(head('OggS')), 'ogg');
  assert.equal(audioExt(head('RIFF\0\0\0\0WAVE')), 'wav');
  assert.equal(audioExt(head('fLaC')), 'flac');
  assert.equal(audioExt(head('\0\0\0\x20ftypM4A ')), 'm4a');
  assert.equal(audioExt(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), 'webm');
  assert.equal(audioExt(head('\x89PNG\r\n\x1a\n')), null);       // imagem com nome .mp3
  assert.equal(audioExt(head('RIFF\0\0\0\0AVI ')), null);         // vídeo AVI, não WAV
  assert.equal(audioExt(head('<html>')), null);
  assert.equal(audioExt(Buffer.from('ID3')), null);              // curto demais
  assert.equal(audioExt('ID3 texto'), null);                     // não é um Buffer
});

test('tira o id dos links do YouTube e recusa outros sítios', () => {
  const id = 'dQw4w9WgXcQ';
  for (const s of [id, `https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?v=${id}&t=42s&list=PL123`, `youtube.com/watch?v=${id}`,
    `https://m.youtube.com/watch?v=${id}`, `https://music.youtube.com/watch?v=${id}`, `https://youtu.be/${id}?si=abc`, `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`, `https://www.youtube.com/live/${id}`, `https://www.youtube-nocookie.com/embed/${id}`, `  ${id}  `])
    assert.equal(youtubeId(s), id, s);
  for (const s of ['', null, 'olá', 'https://vimeo.com/123456789', `https://evil.com/watch?v=${id}`, `https://youtube.com.evil.com/watch?v=${id}`,
    'https://www.youtube.com/watch?v=curto', 'https://www.youtube.com/', 'javascript:alert(1)', `https://youtu.be/${id}x`])
    assert.equal(youtubeId(s), null, String(s));
});
