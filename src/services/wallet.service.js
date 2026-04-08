const pool = require('../config/db')
const generateReference = require('../utils/generateReference')

// GET WALLET
const getWallet = async (userId) => {
  const result = await pool.query(
    `SELECT w.id, w.balance, w.currency, w.created_at,
            u.name, u.email
     FROM wallets w
     JOIN users u ON w.user_id = u.id
     WHERE w.user_id = $1
    `,
    [userId]
  )

  if (result.rows.length === 0) {
    const error = new Error('wallet not found')
    error.statusCode = 404
    throw error
  }

  return result.rows[0]
}


// DEPOSIT
const deposit = async (userId, { amount, description }) => {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // lock the wallet row for this transaction
    // why: if two deposits hit simultaneously, one waits
    // instead of both reading the same balance
    // and overwriting each other
    const walletResult = await client.query(
      `SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE`,
      [userId]
    )

    const wallet = walletResult.rows[0]
    const newBalance = parseFloat(wallet.balance) + parseFloat(amount)
    const reference = generateReference()

    // UPDATE balance
    await client.query(
      `UPDATE wallets SET balance = $1 WHERE user_id = $2`,
      [newBalance, userId]
    )

    // record transaction - always log before 
    // transaction can be considered done
    const txResult = await client.query(
      `INSERT INTO transactions
        (wallet_id, type, amount, balance_after, reference, description)
       VALUES ($1, 'deposit', $2, $3, $4, $5)
       RETURNING *
      `,
      [wallet.id, amount, newBalance, reference, description || 'deposit']
    )

    await client.query('COMMIT')

    return {
      transaction : txResult.rows[0],
      balance : newBalance
    }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

// TRANSFER
const transfer = async (senderId, idempotencyKey, { recipient_email, amount, description }) => {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // get recipient user
    const recipientUser = await client.query(
      `SELECT id FROM users WHERE email = $1`,
      [recipient_email]
    )


    if (recipientUser.rows.length === 0) {
      const error = new Error('recipient not found')
      error.statusCode = 404
      throw error
    }

    const recipientId = recipientUser.rows[0].id

    if (recipientId === senderId) {
      const error = new Error('you cannot transfer to yourself')
      error.statusCode = 400
      throw error
    }


    // lock both wallets - order by user_id to
    // prevent deadlocks
    // why deadlock prevention: if request A locks
    // locks wallet 1 then tries to lock wallet 2
    // while request B locks wallet 2 then tries 
    // to lock wallet - they wait forever
    // always locking in the same order (lower ID first)
    // breaks this cycle
    const walletsResult = await client.query(
      `SELECT * FROM wallets
     WHERE user_id = ANY($1)
     ORDER BY user_id ASC
     FOR UPDATE
    `,
      [[senderId, recipientId]]
    )


    const senderWallet = walletsResult.rows.find(w => w.user_id === senderId)
    const recipientWallet = walletsResult.rows.find(w => w.user_id === recipientId)


    // check sufficient funds
    if (parseFloat(senderWallet.balance) < parseFloat(amount)) {
      const error = new Error('insufficient funds')
      error.statusCode = 400
      throw error
    }


    // compute new balance
    const senderNewBalance = parseFloat(senderWallet.balance) - parseFloat(amount)
    const recipientNewBalance = parseFloat(recipientWallet.balance) + parseFloat(amount)
    const reference = generateReference()


    // update both wallets
    await client.query(
      `UPDATE wallets SET balance = $1 WHERE id = $2`,
      [senderNewBalance, senderWallet.id]
    )

    await client.query(
      `UPDATE wallets SET balance = $1 WHERE id = $2`,
      [recipientNewBalance, recipientWallet.id]
    )

    // record both sides of the transfer under the same
    // reference
    // why same reference: both sides of any tranfer 
    // can always be found
    // by querying WHERE reference = 'TXN-XXX'
    const debitTx = await client.query(
      `INSERT INTO transactions
      (wallet_id, type, amount, balance_after, reference, description)
     VALUES ($1, 'transfer_debit', $2, $3, $4, $5)
     RETURNING *
    `,
      [senderWallet.id, amount, senderNewBalance, reference, description || 'transfer']
    )

    await client.query(
      `INSERT INTO transactions
       (wallet_id, type, amount, balance_after, reference, description)
     VALUES ($1, 'transfer_credit', $2, $3, $4, $5)
    `,
      [recipientWallet.id, amount, recipientNewBalance, reference, description || 'transfer']
    )

    const response = {
      transaction : debitTx.rows[0],
      balance : senderNewBalance
    }

    // save idempotency key + res
    // WHY inside the transaction: if the 
    // commit fails,
    // the key is also not saved - they 
    // succeed or fail together
    await client.query(
      `INSERT INTO idempotency_keys (key, user_id, response)
       VALUES ($1, $2, $3)
      `,
      [idempotencyKey, senderId, JSON.stringify(response)]
    )


    await client.query('COMMIT')

    return response
    
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}


// TRANSACTION HISTORY
const getTransactions = async (userId, query) => {
  const { page = 1, limit = 10, type } = query
  const offset = (page - 1) * limit

  // get wallet id first
  const walletResult = await pool.query(
    `SELECT id FROM wallets WHERE user_id = $1`,
    [userId]
  )

  const walletId = walletResult.rows[0].id

  const conditions = ['t.wallet_id = $1']
  const values = [walletId]
  let i = 2

  if (type) {
    conditions.push(`t.type = $${i++}`)
    values.push(type)
  }


  const where = conditions.join(' AND ')

  const countResult = await pool.query(
    `SELECT COUNT(*) FROM transactions t WHERE ${where}`,
    values
  )

  const total = parseInt(countResult.rows[0].count)

  const result = await pool.query(
    `SELECT
       t.id,
       t.type,
       t.amount,
       t.balance_after,
       t.reference,
       t.description,
       t.created_at
     FROM transactions t
     WHERE ${where}
     ORDER BY t.created_at DESC
     LIMIT $${i++} OFFSET $${i++}
    `,
    [...values, limit, offset]
  )

  return {
    transactions : result.rows,
    pagination : {
      total,
      page : parseInt(page),
      limit : parseInt(limit),
      pages : Math.ceil(total / limit)
    }
  }
}


module.exports = { getWallet, deposit, transfer, getTransactions }

