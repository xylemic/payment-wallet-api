const express = require('express')
const router = express.Router()
const { protect } = require('../middleware/auth.middleware')
const { transferLimiter } = require('../middleware/rateLimiter.middleware')
const { idempotency } = require('../middleware/idempotency.middleware')
const { validateDeposit, validateTransfer } = require('../middleware/validate.middleware')

const {
  getWallet,
  deposit,
  transfer,
  getTransactions
} = require('../controllers/wallet.controller')

router.use(protect)

router.get('/', getWallet)
router.post('/deposit', validateDeposit, deposit)
router.post('/transfer', transferLimiter, validateTransfer, idempotency, transfer)
router.get('/transactions', getTransactions)


module.exports = router


