export default [
  {
    id: 'CANCEL',
    test: (q) => q.freeCancellation === true,
    review: true,
    message: 'Check the cancellation fee.',
  },
]
