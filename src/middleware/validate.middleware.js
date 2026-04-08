const validateDeposit = (req, res, next) => {
  const { amount } = req.body

  if (!amount) {
    const error = new Error('amount is required')
    error.statusCode = 400
    return next(error)
  }

  const parsed = parseFloat(amount)


  if (isNaN(parsed) || parsed <= 0) {
    const error = new Error('amount must be a positive number')
    error.statusCode = 400
    return next(error)
  }

  next()
}


const validateTransfer = (req, res, next) => {
  const { recipient_email, amount } = req.body

  if (!recipient_email || !amount) {
    const error = new Error('recipient_email and amount are required')
    error.statusCode = 400
    return next(error)
  }

  const parsed = parseFloat(amount)

  if (isNaN(parsed) || parsed <= 0) {
    const error = new Error('amount must be a positive number')
    error.statusCode = 400
    return next(error)
  }


  // basic email format check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(recipient_email)) {
    const error = new Error('recipient_email must be a valid email')
    error.statusCode = 400
    return next(error)
  }

  next()
}


module.exports = { validateDeposit, validateTransfer }


