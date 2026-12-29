// A smiling sun. Each ray is a day, and the orange one is today.
const eye = (x) => [[x - 0.95, 4.5], [x - 0.35, 4.5], [x - 0.35, 3.85, 0.35], [x + 0.35, 3.85, 0.35], [x + 0.35, 4.5], [x + 0.95, 4.5], [x + 0.95, 3.2, 0.95], [x - 0.95, 3.2, 0.95]]
export default ({ c, dot, part, tile }) => ({
  name: 'Wellbeing',
  label: 'A · Smiling sun',
  idea: 'A smiling sun, with a ray for each day and today in orange',
  tagline: 'See how your days feel',
  size: 8,
  out: '..',
  layers: [
    [tile(1, 1, 6, 6, [3, 3, 3, 3]) + part(eye(2.75)) + part(eye(5.25)), c.yellow],
    [tile(3, 0, 2, 1, [0.5, 0.5]), c.yellow],
    [tile(7, 3, 1, 2, [0, 0.5, 0.5]), c.yellow],
    [tile(3, 7, 2, 1, [0, 0, 0.5, 0.5]), c.yellow],
    [tile(0, 3, 1, 2, [0.5, 0, 0, 0.5]), c.yellow],
    [dot(1, 1, 1.8), c.yellow],
    [dot(7, 1, 1.8), c.orange],
    [dot(1, 7, 1.8), c.yellow],
    [dot(7, 7, 1.8), c.yellow],
  ],
})
