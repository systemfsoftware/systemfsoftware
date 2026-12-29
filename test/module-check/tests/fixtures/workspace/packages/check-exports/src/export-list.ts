const parseSku = (text: string) => text.trim()
const formatMoney = (cents: number) => (cents / 100).toFixed(2)

export { formatMoney, parseSku as readSku }
