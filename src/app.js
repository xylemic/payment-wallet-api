require('dotenv').config()
const express = require('express')
const app = express()

const authRoutes = require('./routes/auth.routes')
const walletRoutes = require('./routes/wallet.routes')
const { errorHandler } = require('./middleware/error.middleware')

app.use(express.json())

app.use('/api/auth', authRoutes)
app.use('/api/wallet', walletRoutes)


app.use(errorHandler)

module.exports = app


