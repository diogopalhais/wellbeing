// The character 日, which means sun and day. The sun is in its upper window, and the days rise in the lower one.
export default ({ c, dot, hole, tile }) => ({
  name: 'Wellbeing',
  label: 'B · Sun and day',
  idea: 'The character 日, sun and day, with a sun above rising days',
  tagline: 'See how your days feel',
  size: 8,
  out: '..',
  layers: [
    [tile(0, 0, 8, 8, [2, 2, 0, 0]) + hole(1, 1, 6, 2.5, [1, 1, 0, 0]) + hole(1, 4.5, 6, 2.5), c.yellow],
    [dot(4, 2.25, 2.5), c.orange],
    [tile(1, 6, 2, 1), c.yellow],
    [tile(3, 5.25, 2, 1.75), c.yellow],
    [tile(5, 4.5, 2, 2.5), c.yellow],
  ],
})
