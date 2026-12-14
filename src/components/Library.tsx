import { useRef, useState } from 'react';
import type { Asset } from '../state/types';
import { ASSET_DRAG_TYPE } from './CanvasView';

interface Props {
  assets: Asset[];
  busy: boolean;
  onFiles: (files: File[]) => void;
  onPlace: (assetId: string) => void;
  onRemove: (assetId: string) => void;
  onAddText: () => void;
}

export function Library({ assets, busy, onFiles, onPlace, onRemove, onAddText }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <aside className="left">
      <div className="section">
        <h2>Your artwork</h2>
        <div
          className={'dropzone' + (over ? ' over' : '')}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setOver(true);
            }
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            e.stopPropagation();
            setOver(false);
            onFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {busy ? 'Opening files…' : <>Drop files here or <u>click to choose</u></>}
          <div className="hint">PNG, JPG, SVG or PDF. You can pick several at once.</div>
        </div>
        <input
          ref={inputRef}
          data-testid="file-input"
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.svg,.pdf,image/png,image/jpeg,image/svg+xml,application/pdf"
          style={{ display: 'none' }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) onFiles(files);
          }}
        />
        <div className="row">
          <button onClick={onAddText} title="Make a sticker from words">Add text…</button>
        </div>
        {assets.length > 0 && <p className="hint">Click a picture to add it to the page, or drag it where you want it.</p>}
        <div className="library" data-testid="library">
          {assets.map((a) => (
            <div
              key={a.id}
              className="asset"
              title={`Add "${a.name}" to the page`}
              data-testid="library-item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(ASSET_DRAG_TYPE, a.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => onPlace(a.id)}
            >
              <img src={a.previewUrl} alt={a.name} />
              <div className="name">{a.name}</div>
              <button
                className="asset-remove"
                aria-label={`Remove "${a.name}" from your artwork`}
                title="Remove from your artwork"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(a.id);
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
