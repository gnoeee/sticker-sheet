interface Props {
  count: number;
  current: number;
  /** Stickers on each sheet. */
  sizes: number[];
  onSwitch: (index: number) => void;
  onAdd: () => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
}

export function SheetTabs({ count, current, sizes, onSwitch, onAdd, onDuplicate, onDelete }: Props) {
  return (
    <div className="sheet-tabs" data-testid="sheet-tabs">
      <div role="tablist" aria-label="Sheets" className="sheet-tab-list">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            role="tab"
            aria-selected={i === current}
            className={'sheet-tab' + (i === current ? ' active' : '')}
            onClick={() => onSwitch(i)}
            title={`${sizes[i] ?? 0} sticker${sizes[i] === 1 ? '' : 's'}`}
          >
            Sheet {i + 1}
          </button>
        ))}
      </div>
      <button onClick={onAdd} aria-label="Add sheet" title="Add an empty sheet with the same paper and settings">+ Sheet</button>
      <button onClick={() => onDuplicate(current)} aria-label="Copy sheet" title="Make a copy of this sheet">Copy</button>
      {count > 1 && (
        <button
          aria-label={`Delete sheet ${current + 1}`}
          title="Delete this sheet"
          onClick={() => {
            const n = sizes[current] ?? 0;
            if (n && !window.confirm(`Delete Sheet ${current + 1} and its ${n} sticker${n === 1 ? '' : 's'}? (Undo brings it back.)`)) return;
            onDelete(current);
          }}
        >
          Delete
        </button>
      )}
    </div>
  );
}
