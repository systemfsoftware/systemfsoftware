const makeCounter = () => {
  let count = 0
  return { read: () => count, add: () => void count++ }
}

export const { read, add } = makeCounter()
