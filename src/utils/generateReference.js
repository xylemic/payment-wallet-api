const crypto = require('crypto')

// crypto generates a cryptographically random hex
// string
// why hex over Math.random() : Math.random() is
// predictable and not suitable for financial
// references
const generateReference = () => {
  return `TXN-${crypto.randomBytes(8).toString('hex').toUpperCase()}`
}

module.exports = generateReference

