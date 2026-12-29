'use strict';

// Всё, что чаще всего меняется: контакты и музыка.

const contacts = [
  { icon: 'telegram', name: 'Telegram', href: 'https://t.me/mademin_official' },
  { icon: 'whatsapp', name: 'WhatsApp', href: 'https://wa.me/79851405440' },
  { icon: 'instagram', name: 'Instagram', href: 'https://www.instagram.com/mademin_official/' },
  { icon: 'phone', name: 'Позвонить', href: 'tel:+79851405440' }
];

// В каждом файле assets/beats/<file>.mp3 четыре такта по кругу. Чтобы поставить настоящую музыку,
// положите сюда четыре такта плюс четверть секунды и укажите темп. color: цвет пэда
const beats = [
  { name: 'House', file: 'house', tempo: 124, color: '#3f7dff' },
  { name: 'Afro House', file: 'afro', tempo: 120, color: '#5ed13a' },
  { name: 'EDM', file: 'edm', tempo: 128, color: '#a98bff' },
  { name: 'Hip-Hop', file: 'hiphop', tempo: 92, color: '#36c9ee' },
  { name: 'R&B', file: 'rnb', tempo: 76, color: '#2fd6c8' },
  { name: 'Latino', file: 'latino', tempo: 95, color: '#8a5cff' },
  { name: 'Восточная', file: 'vostok', tempo: 100, color: '#5fe3ff' },
  { name: 'Поп-хиты', file: 'pop', tempo: 116, color: '#4a74ff' }
];
