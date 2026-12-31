// A problem with the request that the user can correct (sent as HTTP 400)
class BadRequestError extends Error {}

// The record was changed by someone else in the meantime (sent as HTTP 409)
class ConflictError extends Error {}

module.exports = { BadRequestError, ConflictError };
