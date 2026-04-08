const asyncHandler = require('../utils/asyncHandler')
const { success } = require('../utils/response')
const walletService = require('../services/wallet.service')

const getWallet = asyncHandler(async (req, res) => {
  const wallet = await walletService.getWallet(req.user.id)
  success(res, { wallet })
})


const deposit = asyncHandler(async (req, res) => {
  const { amount, description } = req.body

  if (!amount) {
    const error = new Error('amount is required')
    error.statusCode = 400
    throw error
  }

  if (parseFloat(amount) <= 0) {
    const error = new Error('amount must be greater than zero')
    error.statusCode = 400
    throw error
  }


  const data = await walletService.deposit(req.user.id, { amount, description })
  success(res, data, 201)
})


const transfer = asyncHandler(async (req, res) => {
  const { recipient_email, amount, description } = req.body

  if (!recipient_email || !amount) {
    const error = new Error('recipient_email and amount are required')
    error.statusCode = 400
    throw error
  }


  if (parseFloat(amount) <= 0) {
    const error = new Error('amount must be greater than zero')
    error.statusCode = 400
    throw error
  }


  const data = await walletService.transfer(req.user.id, req.idempotencyKey, {
    recipient_email,
    amount,
    description
  })

  success(res, data, 201)
})


const getTransactions = asyncHandler(async (req, res) => {
  const data = await walletService.getTransactions(req.user.id, req.query)
  success(res, data)
})


module.exports = { getWallet, deposit, transfer, getTransactions }


