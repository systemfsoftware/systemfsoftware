export default function parseSku(text: string): string {
  return text.trim()
}
export const formatMoney = (cents: number) => (cents / 100).toFixed(2)
