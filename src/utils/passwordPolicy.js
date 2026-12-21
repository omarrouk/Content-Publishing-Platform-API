const minLength = 8;
const maxUtf8Bytes = 72;
const byteLimitMessage = (label = "Password") => `${label} must not exceed ${maxUtf8Bytes} UTF-8 bytes`;
const withinByteLimit = (value) => Buffer.byteLength(value, "utf8") <= maxUtf8Bytes;

module.exports = { minLength, maxUtf8Bytes, byteLimitMessage, withinByteLimit };
