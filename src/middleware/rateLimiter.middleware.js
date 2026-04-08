const rateLimit = require('express-rate-limit')


// for auth routes - prevent brute force attacks
const authLimiter = rateLimit({
  windowMs : 15 * 60 * 1000, // 15 mins
  max : 10, // max req per window
  message : {
    success : false,
    message : 'too many attempts, please try again after 15 minutes'
  },
  standardHeaders : true, // return rate limit info in headers
  legacyHeaders : false
})


// for transfer route - stricter, money is involved
const transferLimiter = rateLimit({
  windowMs : 60 * 1000, // 1 min
  max : 5, // max 5 transfers per min
  message : {
    success : false,
    message : 'too many tranfer requests, please slow down'
  },
  standardHeaders : true,
  legacyHeaders : false
})


module.exports = { authLimiter, transferLimiter }

