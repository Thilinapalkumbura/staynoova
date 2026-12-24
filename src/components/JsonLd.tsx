/** Structured data for search engines. "<" is escaped so the content can't close the script tag. */
export function JsonLd({ data }: { data: object }) {
  const json = JSON.stringify(data).split("<").join("\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
