// A face at rest, seen from close: two closed, smiling eyes above a sun that rises like a cheek.
export default ({ c, dot, part, tile }) => {
  const arch = (x) => part([[x, 0, 2], [x + 4, 0, 2], [x + 4, 4], [x + 2.8, 4], [x + 2.8, 2, 0.8], [x + 1.2, 2, 0.8], [x + 1.2, 4], [x, 4]])
  return {
    name: 'Wellbeing',
    label: 'C · Calm face',
    idea: 'Two smiling eyes, and the sun as a smile',
    tagline: 'See how your days feel',
    size: 8,
    out: '..',
    layers: [
      [arch(0), c.yellow],
      [arch(4), c.yellow],
      [tile(0, 4, 2, 4, [0, 0, 0, 2]), c.yellow],
      [part([[2, 4], [6, 4], [6, 8, 2], [2, 8, 2]]), c.orange],
      [tile(6, 4, 2, 4, [0, 0, 2, 0]), c.yellow],
    ],
  }
}
