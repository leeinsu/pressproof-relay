export default [
  {
    id: 'DATA',
    test: (q) =>
      q.requiredData.every((x) =>
        ['print_spec', 'delivery_country'].includes(x),
      ),
    message: 'Unexpected data request.',
  },
]
