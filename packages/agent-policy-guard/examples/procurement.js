export default [
  {
    id: 'CAP',
    test: (q) =>
      Number.isSafeInteger(q.total) && q.total >= 0 && q.total <= 5000,
    message: 'Check the purchase limit.',
  },
]
