const pool = require('../config/db')

const idempotency = async (req, res, next) => {
  const key = req.headers['idempotency-key']

  // if no key provided, reject - tranfers 
  // must always have one
  if (!key) {
    const error = new Error('idempotency-key header is required')
    error.statusCode = 400
    return next(error)
  }

  if (key.length > 100) {
    const error = new Error('idempotency-key must be under 100 characters')
    error.statusCode = 400
    return next(error)
  }

  try {
    // check if we've seen this key before
    const existing = await pool.query(
      `SELECT response FROM idempotency_keys
       WHERE key = $1 AND user_id = $2
      `,
      [key, req.user.id]
    )

    if (existing.rows.length > 0) {
      // key already used - return the original res
      // the client gets the same result
      // as the first req
      return res.status(200).json({
        success : true,
        idempotent : true, // tells the client this
        // was a replay
        ...existing.rows[0].response
      })
    }

    // key is new - attach it to req 
    // so the service can save it
    req.idempotencyKey = key
    next()
  } catch (err) {
    next(err)
  }
}


module.exports = { idempotency }


