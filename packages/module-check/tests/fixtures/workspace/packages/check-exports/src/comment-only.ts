export const formatMoney = (cents: number) => (cents / 100).toFixed(2)

/**
 * Pairs with {@link formatMoney}.
 * @type {typeof formatMoney}
 */
export const parseSku = (text: string) => text.trim() // formatMoney
