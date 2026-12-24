import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'

export function sourceLink(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch { return null }
}

// Collected HTML is untrusted. Keep reading elements only and discard active or remote content.
const readingSchema = {
  ...defaultSchema,
  tagNames: 'a b blockquote br code dd del div dl dt em h1 h2 h3 h4 h5 h6 hr i li ol p pre s span strong table tbody td th thead tr ul'.split(' '),
  attributes: { a: ['href'], ol: ['start'], td: ['align', 'colSpan', 'rowSpan'], th: ['align', 'colSpan', 'rowSpan', 'scope'] },
  strip: [...defaultSchema.strip, 'style', 'iframe', 'object', 'svg', 'math', 'template', 'think', 'reasoning_content'],
}

function ReadableLink({ href, children }) {
  const url = sourceLink(href)
  return url ? <a href={url} target="_blank" rel="noreferrer">{children}</a> : children
}

function ScrollableTable({ node: _node, ...props }) {
  return <div className="artist-source-table" role="region" aria-label="资料表格" tabIndex={0}><table {...props} /></div>
}

const markdownComponents = {
  a: ReadableLink,
  table: ScrollableTable,
  h1: 'h5', h2: 'h5', h3: 'h5', h4: 'h5', h5: 'h5', h6: 'h6',
}
const remarkPlugins = [remarkGfm]
const rehypePlugins = [rehypeRaw, [rehypeSanitize, readingSchema]]

function StructuredContent({ value }) {
  if (Array.isArray(value)) {
    return value.length ? <ul>{value.map((item, index) => <li key={index}><StructuredContent value={item} /></li>)}</ul> : '暂无记录'
  }
  if (value && typeof value === 'object') {
    const fields = Object.entries(value)
    return fields.length ? <dl>{fields.map(([label, item]) => <div key={label}>
      <dt>{label}</dt><dd><StructuredContent value={item} /></dd>
    </div>)}</dl> : '暂无记录'
  }
  if (typeof value === 'boolean') return value ? '是' : '否'
  return value == null || value === '' ? '暂无记录' : String(value)
}

export default function ArtistSourceContent({ value }) {
  if (typeof value !== 'string') return <div className="artist-source-content"><StructuredContent value={value} /></div>

  // Some sources wrap the whole response in a format fence.
  const content = value.trim().replace(/^```(?:markdown|md|html|json)[ \t]*\r?\n([\s\S]*?)\r?\n```$/i, '$1')
  if (/^[{\[]/.test(content)) {
    let structured
    try { structured = JSON.parse(content) } catch { /* Render unfinished snippets as text. */ }
    if (structured && typeof structured === 'object') {
      return <div className="artist-source-content"><StructuredContent value={structured} /></div>
    }
  }

  return <div className="artist-source-content">
    <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={markdownComponents}>
      {content}
    </ReactMarkdown>
  </div>
}
