// Tanggal kalender WITA untuk input tanggal, tanpa pergeseran ke hari sebelumnya di UTC.
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', hourCycle: 'h23',
});

export function calendarDate(now = new Date()) {
  return formatter.format(now).slice(0, 10);
}

export function operationalShift(now = new Date()) {
  const hour = Number(formatter.formatToParts(now).find(p => p.type === 'hour').value);
  // Shift MIDNIGHT berakhir pukul 06.00 pada hari berikutnya.
  return {
    tanggal: calendarDate(hour < 6 ? new Date(now.getTime() - 86400000) : now),
    shift: hour < 6 || hour >= 22 ? 'MIDNIGHT' : hour < 14 ? 'PAGI' : 'SORE',
  };
}

export const monthNames = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function monthName(period) {
  const [year, month] = period.split('-');
  return `${monthNames[Number(month) - 1]} ${year}`;
}
