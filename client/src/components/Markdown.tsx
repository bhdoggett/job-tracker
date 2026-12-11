import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./Markdown.module.css";

// Links open outside the app: in a new browser tab, or the system browser in Electron.
const components: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
};

/**
 * Renders user- or agent-written markdown (task descriptions). GFM turns bare URLs into links.
 * Raw HTML is shown as text, and unsafe link schemes such as javascript: are dropped.
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className ? `${styles.markdown} ${className}` : styles.markdown}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
