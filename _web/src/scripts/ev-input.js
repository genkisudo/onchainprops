/**
 * Reads a number typed by a visitor, or null when it is empty or not a number.
 * "1,5" is 1.5. With `money`, a comma can also group thousands: "1,000" is 1000, "1,234.50" and "1.234,50" are 1234.5.
 * @param {string} raw digits, dots and commas
 * @param {boolean} [money] dollar fields only: "1,500" in a ratio stays 1.5
 */
export function readNumber(raw, money = false) {
  let s = raw.trim();
  if (money) {
    const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
    if (comma > -1 && dot > comma) s = s.replaceAll(',', '');
    else if (dot > -1 && comma > dot) s = s.replaceAll('.', '');
    else if (s.split('.').length > 2) s = s.replaceAll('.', '');
    if (!/^\d*,\d{0,2}$/.test(s)) s = s.replaceAll(',', '');
  }
  s = s.replace(',', '.');
  return s === '' || !Number.isFinite(+s) ? null : +s;
}
