import { useState } from 'react';
import { BaseIcon } from './base';
import { SOURCE_COLORS } from '../services/personalCalendar';

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export default function ColorPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value || '#3b82f6');

  const handleHexInput = (raw) => {
    const next = raw.startsWith('#') ? raw : `#${raw}`;
    setHex(next);
    if (HEX_RE.test(next)) onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {SOURCE_COLORS.map((hexColor) => (
          <BaseIcon
            key={hexColor}
            icon="circle"
            size="sm"
            color={hexColor}
            onClick={() => onChange(hexColor)}
            wrapperClassName={`rounded-full ${
              value?.toLowerCase() === hexColor.toLowerCase()
                ? 'ring-2 ring-offset-1 ring-primary dark:ring-offset-gray-800'
                : ''
            }`}
          />
        ))}
        {(() => {
          const isCustom =
            value &&
            !SOURCE_COLORS.some((c) => c.toLowerCase() === value.toLowerCase());
          return (
            <span
              role="button"
              tabIndex={0}
              className={`relative inline-flex items-center justify-center rounded-full cursor-pointer ${
                isCustom
                  ? 'ring-2 ring-offset-1 ring-primary dark:ring-offset-gray-800'
                  : ''
              }`}
              style={isCustom ? { backgroundColor: value } : undefined}
              onClick={() => setOpen((o) => !o)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setOpen((o) => !o);
              }}
            >
              <BaseIcon
                icon="plus"
                size="sm"
                className={
                  isCustom
                    ? 'fill-white [filter:drop-shadow(0_0_1px_rgba(0,0,0,0.5))]'
                    : 'fill-gray-500 hover:fill-gray-800 dark:hover:fill-gray-200'
                }
              />
            </span>
          );
        })()}
      </div>

      {open && (
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={HEX_RE.test(hex) ? hex : '#3b82f6'}
            onChange={(e) => handleHexInput(e.target.value)}
            className="h-8 w-8 cursor-pointer rounded border-none bg-transparent p-0"
          />
          <input
            type="text"
            value={hex}
            onChange={(e) => handleHexInput(e.target.value)}
            placeholder="#RRGGBB"
            maxLength={7}
            className="w-28 rounded-lg px-2 py-1 text-sm bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none placeholder-gray-400 dark:placeholder-gray-500"
          />
        </div>
      )}
    </div>
  );
}
