const SEASON_8_SLOT_DIGITS = Array.from('𝟢𝟣𝟤𝟥𝟦𝟧𝟨𝟩𝟪𝟫');
const SEASON_8_SLOT_DECORATIONS = ['╭﴾🧡﴿╮', '╰﴾🪩﴿╯', '╭﴾💙﴿╮', '╰﴾🪩﴿╯'];

function formatDoubleStruckDigits(value) {
  return String(value).replace(/\d/g, digit => SEASON_8_SLOT_DIGITS[Number(digit)]);
}

export function formatCampSeason8Export(date, hour, slots = []) {
  const dateParts = String(date || '').split('-');
  const displayDate = dateParts.length === 3
    ? `${dateParts[2]}/${dateParts[1]}`
    : String(date || '');
  const hourMatch = String(hour || '').match(/(\d{1,2})/);
  const displayHour = hourMatch ? String(Number(hourMatch[1])).padStart(2, '0') : '';

  const slotLines = slots.map((slot, index) => {
    const decoration = SEASON_8_SLOT_DECORATIONS[index % SEASON_8_SLOT_DECORATIONS.length];
    const slotNumber = formatDoubleStruckDigits(String(slot.idx).padStart(2, '0'));
    return `${decoration} ᏚᏞⲞᎢ ${slotNumber}: ${slot.team || ''}`;
  });

  return [
    'ᏟᎪᎷᏢᎬⲞNᎪᎢⲞ ꓝᎡᎬᏆᎢᎪᏚ SΞΛSᎧN 8!',
    `ㅤㅤㅤ════ 𝟣ª ŦASΞ ${displayHour}H ════`,
    '',
    `🗓️⤑ᎠᎪᎢᎪ: ${displayDate}`,
    '🆔⤑Ꭼ ᏚᎬNᎻᎪ 𝟣𝟢 ᎷᏆN ᎪNᎢᎬᏚ',
    '🏷️⤑ᎡᎬᏀᎡᎪᏚ NᎪ ᎠᎬᏚᏟᎡᏆᏟ̧Ꭺ̃Ⲟ!',
    '',
    ...slotLines,
    '',
    'ㅤㅤ ᏟᏞᎪᏚᏚᏆꓝᏆᏟᎪᎷ 𝟨 ᏢⲞᎡ ꓝᎪᏚᎬ!',
    '⎾‣⏌FREITAS TV | @Xᴛʀᴇɪɴᴏ_ғʀᴇɪᴛᴀs',
  ].join('\n');
}
