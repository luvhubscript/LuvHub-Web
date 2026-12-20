const PLANS = {
  '15d':  { label: '15 Days',   days: 15,  price: 'Rp 1.500 • RM 0.50 • ¥0.70 • $0.10' },
  '30d':  { label: '30 Days',   days: 30,  price: 'Rp 3.000 • RM 0.90 • ¥1.40 • $0.20' },
  '60d':  { label: '60 Days',   days: 60,  price: 'Rp 5.000 • RM 1.50 • ¥2.30 • $0.35' },
  '120d': { label: '120 Days',  days: 120, price: 'Rp 7.000 • RM 2.00 • ¥3.20 • $0.45' },
  'perm': { label: 'Permanent', days: 0,   price: 'Rp 10.000 • RM 3.00 • ¥4.50 • $0.65' }
};

function computeExpiryJakarta(days) {
  const target = new Date(Date.now() + days * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(target);
}

function nowJakartaString() {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date()) + ' WIB';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'Empty request body.' });
  }

  const deviceId = String(body.deviceId || '').trim().toUpperCase();
  const planKey = String(body.plan || '').trim().toLowerCase();
  const paymentMethod = String(body.paymentMethod || 'QRIS').trim().toUpperCase().slice(0, 24);
  const contact = String(body.contact || '').trim().slice(0, 80);
  const proofDataUrl = String(body.proofDataUrl || '').trim();

  if (!deviceId || !/^[A-Z0-9_-]{4,64}$/.test(deviceId)) {
    return res.status(400).json({ error: 'Device ID tidak valid. Salin langsung dari aplikasi.' });
  }

  const plan = PLANS[planKey];
  if (!plan) {
    return res.status(400).json({ error: 'Paket VIP tidak valid.' });
  }

  const match = proofDataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Harap upload bukti pembayaran berupa gambar (JPG/PNG/WebP).' });
  }

  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
  const imgBuffer = Buffer.from(match[3], 'base64');

  if (imgBuffer.length < 100 || imgBuffer.length > 3 * 1024 * 1024) {
    return res.status(400).json({ error: 'Ukuran gambar bukti tidak valid (maksimal 3 MB).' });
  }

  const orderId = 'VIP-' + Date.now().toString(36).toUpperCase().slice(-6);
  const expDate = plan.days > 0 ? computeExpiryJakarta(plan.days) : null;
  const vipJsonSnippet = planKey === 'perm'
    ? `"${deviceId}"`
    : `{ "device_id": "${deviceId}", "exp": "${expDate}" }`;

  const discordWebhook = process.env.DISCORD_VIP_WEBHOOK || '';
  const tgToken = process.env.TG_BOT_TOKEN || '';
  const tgChatId = process.env.TG_CHAT_ID || '';

  if (!discordWebhook && !(tgToken && tgChatId)) {
    return res.status(503).json({
      error: 'Upload penerima belum dikonfigurasi admin (set DISCORD_VIP_WEBHOOK atau TG_BOT_TOKEN + TG_CHAT_ID di Vercel).',
      needsSetup: true,
      orderId
    });
  }

  const fileName = `${orderId}_${deviceId}.${ext}`;
  let delivered = false;
  let lastErr = '';

  if (discordWebhook) {
    try {
      const form = new FormData();
      const payload = {
        content: `**Order VIP Baru — ${orderId}**`,
        embeds: [
          {
            title: `★ VIP Order: ${plan.label}`,
            color: 0xf5c542,
            fields: [
              { name: 'Order ID', value: `\`${orderId}\``, inline: true },
              { name: 'Paket', value: `${plan.label} (\`${planKey}\`)`, inline: true },
              { name: 'Metode', value: paymentMethod, inline: true },
              { name: 'Harga', value: plan.price, inline: false },
              { name: 'Device ID', value: `\`${deviceId}\``, inline: false },
              { name: 'Kontak Pembeli', value: contact || '-', inline: true },
              { name: 'Waktu', value: nowJakartaString(), inline: true },
              {
                name: `Copy ke vip.json → grup "${planKey}"`,
                value: '```json\n' + vipJsonSnippet + '\n```',
                inline: false
              }
            ],
            image: { url: `attachment://${fileName}` }
          }
        ]
      };
      form.append('payload_json', JSON.stringify(payload));
      form.append('files[0]', new Blob([imgBuffer], { type: mimeType }), fileName);

      const dRes = await fetch(discordWebhook, { method: 'POST', body: form });
      if (dRes.ok) {
        delivered = true;
      } else {
        lastErr = `Discord HTTP ${dRes.status}`;
      }
    } catch (err) {
      lastErr = err && err.message ? err.message : 'Discord webhook error';
    }
  }

  if (tgToken && tgChatId) {
    try {
      const form = new FormData();
      const caption = [
        `★ ORDER VIP BARU (${orderId})`,
        `Paket: ${plan.label} (${planKey})`,
        `Harga: ${plan.price}`,
        `Metode: ${paymentMethod}`,
        `Device ID: ${deviceId}`,
        `Kontak: ${contact || '-'}`,
        `Waktu: ${nowJakartaString()}`,
        ``,
        `Entry vip.json ("${planKey}"):`,
        vipJsonSnippet
      ].join('\n');

      form.append('chat_id', tgChatId);
      form.append('caption', caption);
      form.append('photo', new Blob([imgBuffer], { type: mimeType }), fileName);

      const tRes = await fetch(`https://api.telegram.org/bot${tgToken}/sendPhoto`, {
        method: 'POST',
        body: form
      });
      if (tRes.ok) {
        delivered = true;
      } else {
        lastErr = `Telegram HTTP ${tRes.status}`;
      }
    } catch (err) {
      lastErr = err && err.message ? err.message : 'Telegram send error';
    }
  }

  if (!delivered) {
    return res.status(502).json({
      error: 'Gagal mengirim bukti ke admin (' + (lastErr || 'unknown') + '). Coba lagi atau kirim lewat Discord.'
    });
  }

  return res.status(200).json({
    ok: true,
    orderId,
    plan: plan.label,
    deviceId
  });
}
