export const Row = ({ sku }: { readonly sku: string }) => <li>{sku}</li>

export const Card = { Title: ({ text }: { readonly text: string }) => <h2>{text}</h2> }

export const Stock = ({ skus }: { readonly skus: readonly string[] }) => (
  <section>
    <Card.Title text='Stock' />
    <ul>{skus.map((sku) => <Row key={sku} sku={sku} />)}</ul>
  </section>
)
