const express = require('express')
const router = express.Router()
const { authLimiter } = require('../middleware/rateLimiter.middleware')
const { register, login } = require('../controllers/auth.controller')


// rate limiter applied to both auth routes
router.post('/register', authLimiter, register)
router.post('/login', authLimiter, login)


module.exports = router
