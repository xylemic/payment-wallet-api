const pool = require('../config/db')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')


const register = async ({ name, email, password }) => {
  const existing = await pool.query(
    'SELECT id FROM users where email = $1',
    [email]
  )

  if (existing.rows.length > 0) {
    const error = new Error('email is already in use')
    error.statusCode = 409
    throw error
  }

  const hashedPassword = await bcrypt.hash(password, 10)

  // BEGIN: both inserts must succeed or neither does
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const userResult = await client.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at
      `,
      [name, email, hashedPassword]
    )

    const user = userResult.rows[0]

    // create wallet immediately - user must always
    // have a wallet
    await client.query(
      `INSERT INTO wallets (user_id) VALUES ($1)`,
      [user.id]
    )

    await client.query('COMMIT')

    const token = jwt.sign(
      { id : user.id, email : user.email },
      process.env.JWT_SECRET,
      { expiresIn : '7d' }
    )

    return { user, token }


  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    // always release the client back to the pool
    // if this is forgotten, the pool runs out of 
    // connections and the app hangs
    client.release()
  }
}


const login = async ({ email, password }) => {
  const result = await pool.query(
    'SELECT * FROM users WHERE email = $1',
    [email]
  )

  if (result.rows.length === 0) {
    const error = new Error('invalid credentials')
    error.statusCode = 401
    throw error
  }

  const user = result.rows[0]
  const match = await bcrypt.compare(password, user.password)

  if (!match) {
    const error = new Error('invalid credentials')
    error.statusCode = 401
    throw error
  }

  const token = jwt.sign(
    { id : user.id, email : user.email },
    process.env.JWT_SECRET,
    { expiresIn : '7d' }
  )

  return {
    user : { id : user.id, name : user.name, email : user.email },
    token
  }
}


module.exports = { register, login }

