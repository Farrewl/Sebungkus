import jwt from 'jsonwebtoken'
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret'
function signToken(id) { return jwt.sign({ id }, JWT_SECRET, { expiresIn: '7d' }) }
function authRequired(req, res, next) {
  const token = req.cookies?.token || (req.headers.authorization || '').split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  try {
    req.orgId = jwt.verify(token, JWT_SECRET).id
    next()
  } catch { res.status(401).json({ error: 'Invalid token' }) }
}
function ownsSession(db) {
  return (req, res, next) => {
    const sid = req.params.id || req.body.sessionId
    const s = db.prepare('SELECT organizer_id FROM session WHERE id = ?').get(sid)
    if (!s) return res.status(404).json({ error: 'Sesi tidak ditemukan.' })
    if (s.organizer_id !== req.orgId) return res.status(403).json({ error: 'Akses ditolak.' })
    next()
  }
}
export { signToken, authRequired, ownsSession }
