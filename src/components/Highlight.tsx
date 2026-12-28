import { splitHighlight } from '../search/highlight';

/** Подсветка совпадений запроса в тексте (регистронезависимо). */
export function Highlight(props: { text: string; needle: string | null | undefined }) {
  const needle = props.needle ?? '';
  if (!needle) return <>{props.text}</>;
  const parts = splitHighlight(props.text, needle);
  return (
    <>
      {parts.map((p, i) =>
        p.match
          ? <mark key={i} className="mbe-hl">{p.text}</mark>
          : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}
