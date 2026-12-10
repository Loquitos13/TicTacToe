// Playlists prontas (painel do formador → 🎵 Músicas): músicas de Kevin MacLeod (incompetech.com), com a licença
// Creative Commons BY 4.0 — podem tocar-se em formações (também pagas) desde que se diga o nome do autor: enquanto
// alguma destas playlists estiver escolhida, a sala de espera mostra o crédito.
// Nada vem com o quiz: o servidor descarrega cada música só quando é precisa e guarda-a em data/uploads/musica/.
const BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
const CREDIT = 'Kevin MacLeod (incompetech.com) · CC BY 4.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/deed.pt';

const PACKS = [
  { id: 'elevador', emoji: '🛗', name: 'Música de elevador', desc: 'Jazz suave e lounge, como num elevador ou na receção de um hotel.',
    tracks: [['Local Forecast - Elevator', 189], ['Lobby Time', 193], ['Leopard Print Elevator', 328], ['On Hold for You', 218], ['Airport Lounge', 308], ['Your Call', 224], ['Mining by Moonlight', 204], ['Pleasant Porridge', 171]] },
  { id: 'loja', emoji: '👗', name: 'Loja de roupa', desc: 'Funk, disco e pop eletrónica com ritmo, como numa loja de roupa.',
    tracks: [['Funky Chunk', 239], ['Disco Medusae', 221], ['Newer Wave', 175], ['Getting it Done', 210], ['Pamgaea', 169], ['Electro Cabello', 191], ['Funkorama', 201], ['Chill Wave', 240], ['Realizer', 310]] },
  { id: 'cafe', emoji: '☕', name: 'Café e bossa nova', desc: 'Bossa nova e jazz descontraído, como num café ao fim da tarde.',
    tracks: [['Bossa Antigua', 283], ['Jazz Brunch', 323], ['BossaBossa', 167], ['Backbay Lounge', 267], ['Cool Vibes', 218], ['Smooth Lovin', 259], ['George Street Shuffle', 268], ['Hep Cats', 251]] },
  { id: 'festa', emoji: '🎉', name: 'Festa', desc: 'Animada e divertida, para a classificação e o fim do quiz.',
    tracks: [['Upbeat Forever', 195], ['Hustle', 121], ['Brightly Fancy', 135], ['Blue Ska', 146], ['Sunflower Dance Party', 345], ['Happy Alley', 80], ['Glitter Blast', 178], ['Funin and Sunin', 219], ['Club Seamus', 146]] },
  { id: 'calma', emoji: '🌿', name: 'Calma para pensar', desc: 'Leve e tranquila, boa para pensar durante as perguntas.',
    tracks: [['Wallpaper', 220], ['Easy Lemon', 126], ['Carefree', 205], ['Life of Riley', 235], ['Inspired', 286], ['Dreamer', 204], ['Fretless', 336], ['Daily Beetle', 317]] },
].map(p => ({ ...p, tracks: p.tracks.map(([title, dur]) => ({ key: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), title, dur, url: BASE + encodeURIComponent(title + '.mp3') })) }));

module.exports = { PACKS, CREDIT, LICENSE_URL, HOST: new URL(BASE).hostname };
