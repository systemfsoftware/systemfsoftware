export default {
  keys() {
    return Object.keys(globalThis).sort().join(',')
  },
  twice(n) {
    return n * 2
  },
}
