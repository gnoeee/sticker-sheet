import { useEffect, useState } from 'react';
import { pdfThumbnail, type PendingPdf } from '../lib/importers';

interface Props {
  pdf: PendingPdf;
  onCancel: () => void;
  onConfirm: (pages: number[]) => void;
}

const MAX_THUMBS = 60;

export function PdfPagePicker({ pdf, onCancel, onConfirm }: Props) {
  const [chosen, setChosen] = useState<Set<number>>(() => new Set([0]));
  const [thumbs, setThumbs] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let i = 0; i < Math.min(pdf.pageCount, MAX_THUMBS); i++) {
        try {
          const url = await pdfThumbnail(pdf, i);
          if (cancelled) return;
          setThumbs((t) => ({ ...t, [i]: url }));
        } catch {
          /* leave the placeholder */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf]);

  const toggle = (i: number) =>
    setChosen((c) => {
      const n = new Set(c);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const pages = Array.from({ length: pdf.pageCount }, (_, i) => i);
  return (
    <div className="modal-bg" role="dialog" aria-label="Choose PDF pages">
      <div className="modal">
        <h3>Which pages of "{pdf.name}" do you want?</h3>
        <p className="hint">This PDF has {pdf.pageCount} pages. Each page you tick becomes its own sticker artwork.</p>
        <div className="row">
          <button onClick={() => setChosen(new Set(pages))}>Select all</button>
          <button onClick={() => setChosen(new Set())}>Select none</button>
        </div>
        <div className="pages">
          {pages.map((i) => (
            <label key={i}>
              {thumbs[i] ? <img src={thumbs[i]} alt={`Page ${i + 1}`} /> : <div style={{ height: 120 }} />}
              <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} aria-label={`Page ${i + 1}`} /> Page {i + 1}
            </label>
          ))}
        </div>
        <div className="actions">
          <button onClick={onCancel}>Cancel</button>
          <button className="primary" disabled={!chosen.size} onClick={() => onConfirm([...chosen].sort((a, b) => a - b))}>
            Add {chosen.size} page{chosen.size === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}
