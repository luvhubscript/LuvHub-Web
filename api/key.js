import crypto from 'crypto';

const ALPH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export default async function handler(req, res) {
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
      if (!verifyText.toUpperCase().includes('TRUE')) {
        return res.status(403).json({ error: 'Linkvertise menolak hash: ' + verifyText });
      }

      const exp = Date.now() + 5 * 60 * 1000;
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
