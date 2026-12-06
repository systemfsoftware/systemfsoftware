function again() {
  return again()
}

export default {
  deep() {
    return again()
  },
}
