// A heart from four blocks. One block is a sun.
export default ({ c, dot, tile }) => ({
  name: 'Wellbeing', label: 'I · Heart', idea: 'A heart in four parts, and one is the sun', tagline: 'See how your days feel', size: 8, out: '..',
  layers: [
    [tile(0, 0, 4, 4, [2, 2, 0, 0]), c.yellow],
    [dot(6, 2, 4), c.orange],
    [tile(0, 4, 4, 4, [0, 0, 0, 4]), c.yellow],
    [tile(4, 4, 4, 4, [0, 0, 4, 0]), c.yellow],
  ],
})
