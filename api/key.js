import crypto from 'crypto';

const ALPH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALLOWED_REFS = ['linkvertise.com', 'loot-link.com', 'safelinku.com', 'luvhub.my.id'];

export default function handler(req, res) {
  const ref = (req.headers.referer || '').toLowerCase();
  if (!ALLOWED_REFS.some(d => ref.includes(d))) {
    return res.status(403).json({ error: 'Complete the ad verification first.' });
  }
  const dev = String(req.query.device || '').trim().toUpperCase();
  if (!dev) return res.status(400).json({ error: 'Device ID required' });

  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const salt = process.env.KEY_SALT || '';
  const dig = crypto.createHash('sha256').update(`DAILY|${day}|${dev}|${salt}`).digest();
  let key = 'LUV-';
  for (let i = 0; i < 28; i++) key += ALPH[dig[i] % 36];
  res.status(200).json({ key });
}
