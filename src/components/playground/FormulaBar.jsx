import React, { useEffect, useState } from 'react'

export function getColLetter(index) {
  let temp = index;
  let letter = '';
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

export default function FormulaBar({ selectedCell, value = '', onChange, onCommit }) {
  const [localValue, setLocalValue] = useState(value)

  useEffect(() => {
    setLocalValue(value)
  }, [value, selectedCell])

  const cellRef = selectedCell
    ? `${getColLetter(selectedCell.col)}${selectedCell.row + 1}`
    : ''

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      onChange(localValue)
      onCommit()
      e.target.blur()
    } else if (e.key === 'Tab') {
      onChange(localValue)
      onCommit()
    } else if (e.key === 'Escape') {
      setLocalValue(value)
      e.target.blur()
    }
  }

  const handleBlur = () => {
    onChange(localValue)
  }

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 bg-gray-50 text-sm h-11">
      {/* Cell Reference Box */}
      <div className="w-16 h-7 bg-white border border-gray-300 rounded text-gray-700 flex items-center justify-center font-mono font-medium text-xs shadow-sm select-none">
        {cellRef || '—'}
      </div>

      {/* Separator Divider */}
      <div className="h-4 w-px bg-gray-300" />

      {/* Pencil / Formula Icon */}
      <div className="flex items-center justify-center text-gray-400 select-none px-1">
        <span className="text-sm font-serif font-semibold italic text-gray-500">fx</span>
      </div>

      {/* Input Field */}
      <div className="flex-1 relative">
        <input
          type="text"
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          placeholder={selectedCell ? "Enter value or formula starting with =" : "Select a cell to enter values"}
          disabled={!selectedCell}
          className="w-full h-7 px-3 bg-white border border-gray-300 rounded text-gray-800 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-400 font-mono shadow-sm transition-all"
        />
      </div>
    </div>
  )
}
