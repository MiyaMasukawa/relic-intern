// Vercel の入口。すべてのURLをここに集めて、server.js と同じ処理で返す（vercel.json の rewrites）。
module.exports = require('../server').handler;
