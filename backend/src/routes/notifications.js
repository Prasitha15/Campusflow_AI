const router = require('express').Router();
const { query, exec, one } = require('../db/pool');
const { authenticate } = require('../middleware/auth');
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const rows = await query('SELECT id, request_id, type, title, message, is_read, created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100', [req.user.id]);
    const unread = (await one('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND is_read=0', [req.user.id])).n;
    res.json({ notifications: rows, unread });
  } catch (e) { next(e); }
});
router.post('/read-all', async (req, res, next) => {
  try { await exec('UPDATE notifications SET is_read=1 WHERE user_id=?', [req.user.id]); res.json({ ok: true }); } catch (e) { next(e); }
});
router.post('/:id/read', async (req, res, next) => {
  try { await exec('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [req.params.id, req.user.id]); res.json({ ok: true }); } catch (e) { next(e); }
});
module.exports = router;
