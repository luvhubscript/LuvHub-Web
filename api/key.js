import crypto from 'crypto';

const ALPH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALLOWED_REFS = ['luvhub.my.id/claim-k9x2p', 'luvhubweb.vercel.app/claim-k9x2p', 'linkvertise.com'];

export default async function handler(req, res) {
  const ref = (req.headers.referer || '').toLowerCase();
  if (!ALLOWED_REFS.some(d => ref.includes(d))) {
    return res.status(403).json({ error: 'Complete the ad verification first.' });
  }

  const secret = process.env.KEY_SALT || process.env.LINKVERTISE_TOKEN || '';

  if (req.query.hash) {
    const hash = String(req.query.hash).trim();
    const token = process.env.LINKVERTISE_TOKEN;
    if (!token) return res.status(500).json({ error: 'Server error: LINKVERTISE_TOKEN belum diset.' });

    try {
      const verifyRes = await fetch(
        `https://publisher.linkvertise.com/api/v1/anti_bypassing?token=${encodeURIComponent(token)}&hash=${encodeURIComponent(hash)}`,
        { method: 'POST' }
      );
      const verifyText = (await verifyRes.text()).trim();
      if (verifyText !== 'TRUE') {
        return res.status(403).json({ error: 'Verification failed or expired.' });
      }

      const exp = Date.now() + 5 * 60 * 1000; // Berlaku 5 menit
      const sig = crypto.createHmac('sha256', secret).update(`TICKET|${exp}`).digest('hex');
      return res.status(200).json({ ticket: `${exp}.${sig}` });
    } catch {
      return res.status(500).json({ error: 'Failed to contact Linkvertise.' });
    }
  }

  const ticket = String(req.query.ticket || '');
  const [exp, sig] = ticket.split('.');
  const expectedSig = crypto.createHmac('sha256', secret).update(`TICKET|${exp}`).digest('hex');

  if (!exp || !sig || Date.now() > Number(exp) || sig !== expectedSig) {
    return res.status(403).json({ error: 'Session expired. Please complete Linkvertise again.' });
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
